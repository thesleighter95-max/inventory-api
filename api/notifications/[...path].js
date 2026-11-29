import { getApps, initializeApp, cert } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { verifyPdaSession } from "../[...path].js";

const SITE_ID = "e313c744-9353-4095-9c78-0512372311eb";
const STORE = "inventory";
const BASE = `https://api.netlify.com/api/v1/sites/${SITE_ID}/blobs/${STORE}`;
const TOKEN_KEY = "dsh-mobile-fcm-devices.json";
const ANNOUNCEMENT_KEY = "dsh-mobile-announcements.json";

function auth(req) {
  const header = String(req.headers.authorization || "");
  return verifyPdaSession(header.startsWith("Bearer ") ? header.slice(7) : "");
}
function getFirebase() {
  if (!getApps().length) {
    const projectId = process.env.FIREBASE_PROJECT_ID || "";
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL || "";
    const privateKey = String(process.env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n");
    if (!projectId || !clientEmail || !privateKey) throw new Error("Konfigurasi Firebase belum lengkap di Vercel.");
    initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  }
  return getMessaging();
}
function netlifyHeaders() {
  const token = process.env.NETLIFY_TOKEN || "";
  if (!token) throw new Error("NETLIFY_TOKEN belum dikonfigurasi di Vercel.");
  return { Authorization: "Bearer " + token };
}
async function readBlob(key, fallback) {
  const r = await fetch(BASE + "/" + encodeURIComponent(key), { headers: netlifyHeaders(), cache: "no-store" });
  if (r.status === 404) return fallback;
  if (!r.ok) throw new Error("Gagal membaca penyimpanan notifikasi (HTTP " + r.status + ").");
  const signed = await r.json();
  if (!signed.url) return fallback;
  const data = await fetch(signed.url, { cache: "no-store" });
  if (!data.ok) throw new Error("Gagal mengambil data notifikasi.");
  return await data.json();
}
async function writeBlob(key, value) {
  const r = await fetch(BASE + "/" + encodeURIComponent(key), {
    method: "PUT",
    headers: { ...netlifyHeaders(), "Content-Type": "application/json" }
  });
  if (!r.ok) throw new Error("Gagal menyiapkan penyimpanan notifikasi (HTTP " + r.status + ").");
  const signed = await r.json();
  if (!signed.url) throw new Error("URL penyimpanan notifikasi tidak tersedia.");
  const put = await fetch(signed.url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
  if (!put.ok) throw new Error("Gagal menyimpan data notifikasi.");
}
async function bodyJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  let raw = "";
  for await (const chunk of req) raw += chunk;
  try { return JSON.parse(raw || "{}"); } catch { return {}; }
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(200).end();

  try {
    const url = new URL(req.url, "https://local.invalid");
    const action = url.pathname.split("/").filter(Boolean).pop() || "";
    const session = auth(req);
    if (!session) return res.status(401).json({ success: false, message: "Sesi tidak valid atau sudah kedaluwarsa." });

    if (action === "register" && req.method === "POST") {
      const body = await bodyJson(req);
      const token = String(body.token || "").trim();
      if (token.length < 40 || token.length > 8192) return res.status(400).json({ success: false, message: "Token perangkat tidak valid." });
      const db = await readBlob(TOKEN_KEY, { devices: [] });
      const devices = Array.isArray(db.devices) ? db.devices : [];
      const username = String(session.sub || "").slice(0, 100);
      const existing = devices.findIndex(x => x.token === token);
      const entry = { token, username, updatedAt: new Date().toISOString() };
      if (existing >= 0) devices[existing] = entry; else devices.push(entry);
      await writeBlob(TOKEN_KEY, { devices });
      return res.status(200).json({ success: true });
    }

    if (action === "send" && req.method === "POST") {
      if (session.role !== "admin") return res.status(403).json({ success: false, message: "Hanya Admin yang boleh mengirim pengumuman." });
      const body = await bodyJson(req);
      const title = String(body.title || "").trim().slice(0, 100);
      const message = String(body.message || "").trim().slice(0, 1000);
      const category = ["Informasi", "Penting", "Darurat"].includes(body.category) ? body.category : "Informasi";
      if (!title || !message) return res.status(400).json({ success: false, message: "Judul dan isi pengumuman wajib diisi." });
      const db = await readBlob(TOKEN_KEY, { devices: [] });
      const devices = Array.isArray(db.devices) ? db.devices : [];
      const tokens = [...new Set(devices.map(x => x.token).filter(Boolean))];
      const record = { id: Date.now().toString(), title, message, category, target: "SEMUA", sentAt: new Date().toISOString(), sentBy: session.sub, recipientCount: tokens.length };
      const history = await readBlob(ANNOUNCEMENT_KEY, []);
      await writeBlob(ANNOUNCEMENT_KEY, [record, ...(Array.isArray(history) ? history : [])].slice(0, 300));
      if (!tokens.length) return res.status(200).json({ success: true, sent: 0, failed: 0, message: "Pengumuman tersimpan, belum ada perangkat yang terdaftar." });
      const messaging = getFirebase();
      let sent = 0, failed = 0;
      const invalid = new Set();
      for (let i = 0; i < tokens.length; i += 500) {
        const batch = tokens.slice(i, i + 500);
        const result = await messaging.sendEachForMulticast({
          tokens: batch,
          notification: { title, body: message },
          data: { announcementId: record.id, category },
          android: { priority: "high", notification: { channelId: "dsh_announcements", sound: "default" } }
        });
        sent += result.successCount;
        failed += result.failureCount;
        result.responses.forEach((item, index) => {
          const code = item.error && item.error.code;
          if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") invalid.add(batch[index]);
        });
      }
      if (invalid.size) await writeBlob(TOKEN_KEY, { devices: devices.filter(x => !invalid.has(x.token)) });
      record.sentCount = sent; record.failedCount = failed;
      const updated = await readBlob(ANNOUNCEMENT_KEY, []);
      if (Array.isArray(updated) && updated.length) { updated[0] = record; await writeBlob(ANNOUNCEMENT_KEY, updated); }
      return res.status(200).json({ success: true, sent, failed, invalidRemoved: invalid.size, announcement: record });
    }

    if (action === "history" && req.method === "GET") {
      if (session.role !== "admin") return res.status(403).json({ success: false, message: "Akses Admin diperlukan." });
      return res.status(200).json({ success: true, announcements: await readBlob(ANNOUNCEMENT_KEY, []) });
    }
    return res.status(404).json({ success: false, message: "Endpoint not found." });
  } catch (error) {
    console.error("DSH notifications:", error);
    return res.status(500).json({ success: false, message: error.message || "Internal server error." });
  }
}
