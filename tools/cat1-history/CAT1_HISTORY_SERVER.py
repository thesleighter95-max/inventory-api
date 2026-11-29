import csv
import io
import json
import logging
from logging.handlers import RotatingFileHandler
import os
import re
import sqlite3
import threading
import time
from datetime import datetime, date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
from urllib.request import Request, urlopen

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

def load_env_file():
    env_path = os.path.join(BASE_DIR, ".env")
    if os.path.exists(env_path):
        with open(env_path, "r", encoding="utf-8") as handle:
            for line in handle:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    key, value = line.split("=", 1)
                    os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))

load_env_file()
CAT1_CSV_URL = os.getenv("CAT1_CSV_URL", "").strip()
SETTING_CSV_URL = os.getenv("SETTING_CSV_URL", "").strip()
API_TOKEN = os.getenv("CAT1_HISTORY_TOKEN", "").strip()
DB_PATH = os.getenv("CAT1_HISTORY_DB", os.path.join(BASE_DIR, "database", "cat1_history.db"))
HOST = os.getenv("CAT1_HISTORY_HOST", "127.0.0.1")
PORT = int(os.getenv("CAT1_HISTORY_PORT", "8013"))
POLL_SECONDS = max(60, int(os.getenv("CAT1_HISTORY_POLL_SECONDS", "300")))
AUTO_SAVE = os.getenv("CAT1_HISTORY_AUTO_SAVE", "0").strip() == "1"
LOG_PATH = os.getenv("CAT1_HISTORY_LOG", os.path.join(BASE_DIR, "logs", "cat1_history.log"))
os.makedirs(os.path.dirname(os.path.abspath(DB_PATH)), exist_ok=True)
os.makedirs(os.path.dirname(os.path.abspath(LOG_PATH)), exist_ok=True)
logger = logging.getLogger("cat1_history")
logger.setLevel(logging.INFO)
handler = RotatingFileHandler(LOG_PATH, maxBytes=5 * 1024 * 1024, backupCount=5, encoding="utf-8")
handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
logger.addHandler(handler)
logger.info("Logging aktif. Database: %s", DB_PATH)
db_lock = threading.Lock()

def connect_db():
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    return conn

def initialize_db():
    with connect_db() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS snapshots (
            report_date TEXT PRIMARY KEY, source_timestamp TEXT NOT NULL,
            row_count INTEGER NOT NULL, column_count INTEGER NOT NULL,
            payload_json TEXT NOT NULL, saved_at TEXT NOT NULL
        )""")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_snapshots_saved_at ON snapshots(saved_at)")
        conn.commit()

def fetch_text(url):
    if not url:
        raise RuntimeError("URL sumber belum diatur di file .env")
    req = Request(url, headers={"User-Agent": "Cat1-History-Server/1.0", "Cache-Control": "no-cache"})
    with urlopen(req, timeout=30) as response:
        if response.status != 200:
            raise RuntimeError("HTTP sumber: " + str(response.status))
        return response.read().decode("utf-8-sig")

def parse_csv(content):
    return list(csv.reader(io.StringIO(content)))

def read_source_timestamp():
    rows = parse_csv(fetch_text(SETTING_CSV_URL))
    if not rows or len(rows[0]) < 2:
        raise RuntimeError("Setting CSV tidak memiliki kolom B1")
    raw = rows[0][1].strip()
    match = re.search(r"(\d{1,2})/(\d{1,2})/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})", raw)
    if not match:
        raise RuntimeError("Format Setting!B1 tidak terbaca: " + raw[:80])
    updated = datetime(int(match.group(3)), int(match.group(2)), int(match.group(1)),
                       int(match.group(4)), int(match.group(5)), int(match.group(6)))
    return raw, updated

def collect_snapshot():
    raw_timestamp, updated = read_source_timestamp()
    if updated.date() != datetime.now().date():
        return {"saved": False, "reason": "Timestamp Setting belum diperbarui hari ini",
                "source_timestamp": raw_timestamp}
    report_date = (updated.date() - timedelta(days=1)).isoformat()
    rows = parse_csv(fetch_text(CAT1_CSV_URL))
    if len(rows) < 3:
        raise RuntimeError("CSV Cat1 belum memiliki header dan data yang cukup")
    headers = rows[1]
    if len(headers) != 20:
        raise RuntimeError("Jumlah kolom CSV Cat1 bukan 20; ditemukan " + str(len(headers)))
    data_rows = []
    for row in rows[2:]:
        if any(str(value).strip() for value in row):
            data_rows.append((row + [""] * 20)[:20])
    if not data_rows:
        raise RuntimeError("CSV Cat1 tidak memiliki baris data; snapshot tidak disimpan")
    payload = {"report_date": report_date, "source_timestamp": raw_timestamp,
               "headers": headers, "rows": data_rows}
    payload_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    saved_at = datetime.now().astimezone().isoformat(timespec="seconds")
    with db_lock:
        with connect_db() as conn:
            exists = conn.execute("SELECT 1 FROM snapshots WHERE report_date=?", (report_date,)).fetchone()
            if exists:
                return {"saved": False, "reason": "Snapshot tanggal ini sudah tersimpan; tidak ditimpa",
                        "report_date": report_date, "row_count": len(data_rows)}
            conn.execute("""INSERT INTO snapshots
                (report_date, source_timestamp, row_count, column_count, payload_json, saved_at)
                VALUES (?, ?, ?, ?, ?, ?)""",
                (report_date, raw_timestamp, len(data_rows), 20, payload_json, saved_at))
            conn.commit()
    return {"saved": True, "report_date": report_date, "row_count": len(data_rows),
            "column_count": 20, "source_timestamp": raw_timestamp, "saved_at": saved_at}

def get_dates():
    with connect_db() as conn:
        rows = conn.execute("SELECT report_date,row_count,saved_at FROM snapshots ORDER BY report_date DESC").fetchall()
    return [dict(row) for row in rows]

def get_snapshot(report_date):
    with connect_db() as conn:
        row = conn.execute("SELECT payload_json FROM snapshots WHERE report_date=?", (report_date,)).fetchone()
    return json.loads(row["payload_json"]) if row else None

def get_latest():
    with connect_db() as conn:
        row = conn.execute("SELECT payload_json FROM snapshots ORDER BY report_date DESC LIMIT 1").fetchone()
    return json.loads(row["payload_json"]) if row else None

def poll_loop():
    while True:
        if AUTO_SAVE:
            try:
                logger.info("SNAPSHOT %s", json.dumps(collect_snapshot(), ensure_ascii=False))
            except Exception as exc:
                logger.exception("Snapshot otomatis gagal: %s", exc)
        else:
            logger.info("Mode aman: auto-save nonaktif.")
        time.sleep(POLL_SECONDS)

class Handler(BaseHTTPRequestHandler):
    server_version = "Cat1History/1.0"
    def log_message(self, fmt, *args):
        logger.info("HTTP " + fmt, *args)
    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)
    def authorized(self):
        if not API_TOKEN:
            self.send_json(503, {"error": "CAT1_HISTORY_TOKEN belum diatur"})
            return False
        if self.headers.get("Authorization", "") != "Bearer " + API_TOKEN:
            self.send_json(401, {"error": "Unauthorized"})
            return False
        return True
    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            self.send_json(200, {"ok": True, "service": "cat1-history", "port": PORT})
            return
        if not self.authorized():
            return
        if parsed.path == "/api/cat1/dates":
            self.send_json(200, {"dates": get_dates()})
        elif parsed.path == "/api/cat1/latest":
            payload = get_latest()
            self.send_json(200, payload if payload else {"error": "Belum ada snapshot"})
        elif parsed.path == "/api/cat1/snapshot":
            report_date = parse_qs(parsed.query).get("date", [""])[0]
            try:
                date.fromisoformat(report_date)
            except ValueError:
                self.send_json(400, {"error": "Parameter date wajib YYYY-MM-DD"})
                return
            payload = get_snapshot(report_date)
            self.send_json(200, payload) if payload else self.send_json(404, {"error": "Snapshot belum tersedia"})
        else:
            self.send_json(404, {"error": "Endpoint tidak ditemukan"})
    def do_POST(self):
        if not self.authorized():
            return
        if urlparse(self.path).path != "/api/cat1/snapshot/run":
            self.send_json(404, {"error": "Endpoint tidak ditemukan"})
            return
        try:
            self.send_json(200, collect_snapshot())
        except Exception as exc:
            logger.exception("Snapshot manual gagal: %s", exc)
            self.send_json(500, {"error": str(exc)})

def main():
    initialize_db()
    logger.info("Cat1 History Server aktif | DB=%s | URL=http://%s:%s | Poll=%s | Auto-save=%s", DB_PATH, HOST, PORT, POLL_SECONDS, AUTO_SAVE)
    threading.Thread(target=poll_loop, daemon=True).start()
    try:
        ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
    except Exception:
        logger.exception("Server berhenti karena error")
        raise

if __name__ == "__main__":
    main()
