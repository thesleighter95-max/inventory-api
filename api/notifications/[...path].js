import { getApps, initializeApp, cert } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { verifyPdaSession } from "../[...path].js";

function auth(req) {
  const header = String(req.headers.authorization || "");
  return verifyPdaSession(header.startsWith("Bearer ") ? header.slice(7) : "");
}

function getFirebase() {
  if (!getApps().length) {
    const projectId = process.env.FIREBASE_PROJECT_ID || "";
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL || "";
    const privateKey = String(process.env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n");
    if (!projectId || !clientEmail || !privateKey) {
      throw new Error("Konfigurasi Firebase belum lengkap di Vercel.");
    }
    initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  }
  return getMessaging();
}

async function callAnnouncementGas(action, data = {}) {
  const gasUrl = process.env.DSH_ANNOUNCEMENT_GAS_URL || "";
  const secret = process.env.DSH_ANNOUNCEMENT_SECRET || "";
  if (!gasUrl || !secret) {
    throw new Error("DSH_ANNOUNCEMENT_GAS_URL atau DSH_ANNOUNCEMENT_SECRET belum dikonfigurasi di Vercel.");
  }
  const response = await fetch(gasUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action, secret, data }),
    redirect: "follow",
    cache: "no-store"
  });
  const raw = await response.text();
  let payload;
  try { payload = JSON.parse(raw); }
  catch { throw new Error("Respons Google Apps Script bukan JSON. Periksa URL deployment dan akses Web App."); }
  if (!response.ok || !payload || payload.success !== true) {
    throw new Error(payload && payload.message ? payload.message : "Google Apps Script menolak permintaan.");
  }
  return payload.result;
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
    if (!session) {
      return res.status(401).json({ success: false, message: "Sesi tidak valid atau sudah kedaluwarsa." });
    }

    if (action === "register" && req.method === "POST") {
      const body = await bodyJson(req);
      const token = String(body.token || "").trim();
      if (token.length < 40 || token.length > 8192) {
        return res.status(400).json({ success: false, message: "Token perangkat tidak valid." });
      }
      await callAnnouncementGas("registerDevice", {
        token,
        username: String(session.sub || "").slice(0, 100)
      });
      return res.status(200).json({ success: true });
    }

    if (action === "send" && req.method === "POST") {
      if (String(session.role || "").toLowerCase() !== "admin") {
        return res.status(403).json({ success: false, message: "Hanya Admin yang boleh mengirim pengumuman." });
      }

      const body = await bodyJson(req);
      const title = String(body.title || "").trim().slice(0, 100);
      const message = String(body.message || "").trim().slice(0, 1000);
      const category = ["Informasi", "Penting", "Darurat"].includes(body.category)
        ? body.category : "Informasi";

      if (!title || !message) {
        return res.status(400).json({ success: false, message: "Judul dan isi pengumuman wajib diisi." });
      }

      const devices = await callAnnouncementGas("listDevices");
      const tokens = [...new Set((Array.isArray(devices) ? devices : [])
        .map(item => String(item.token || "").trim())
        .filter(Boolean))];

      const record = {
        id: Date.now().toString(),
        title,
        message,
        category,
        target: "SEMUA",
        sentAt: new Date().toISOString(),
        sentBy: String(session.sub || ""),
        recipientCount: tokens.length
      };

      await callAnnouncementGas("saveAnnouncement", {
        ...record,
        status: tokens.length ? "DIPROSES" : "TERSIMPAN"
      });

      if (!tokens.length) {
        return res.status(200).json({
          success: true, sent: 0, failed: 0,
          message: "Pengumuman tersimpan, belum ada perangkat yang terdaftar."
        });
      }

      const messaging = getFirebase();
      let sent = 0;
      let failed = 0;
      const invalid = [];

      for (let i = 0; i < tokens.length; i += 500) {
        const batch = tokens.slice(i, i + 500);
        const result = await messaging.sendEachForMulticast({
          tokens: batch,
          notification: { title, body: message },
          data: { announcementId: record.id, category },
          android: {
            priority: "high",
            notification: { channelId: "dsh_announcements", sound: "default" }
          }
        });

        sent += result.successCount;
        failed += result.failureCount;
        result.responses.forEach((item, index) => {
          const code = item.error && item.error.code;
          if (code === "messaging/registration-token-not-registered" ||
              code === "messaging/invalid-registration-token") {
            invalid.push(batch[index]);
          }
        });
      }

      if (invalid.length) {
        await callAnnouncementGas("removeDevices", { tokens: invalid });
      }

      await callAnnouncementGas("updateAnnouncement", {
        id: record.id,
        status: failed ? "SEBAGIAN_GAGAL" : "TERKIRIM"
      });

      return res.status(200).json({
        success: true, sent, failed, invalidRemoved: invalid.length,
        announcement: { ...record, sentCount: sent, failedCount: failed }
      });
    }

    if (action === "history" && req.method === "GET") {
      if (String(session.role || "").toLowerCase() !== "admin") {
        return res.status(403).json({ success: false, message: "Akses Admin diperlukan." });
      }
      const announcements = await callAnnouncementGas("listAnnouncements");
      return res.status(200).json({
        success: true,
        announcements: Array.isArray(announcements) ? announcements : []
      });
    }

    return res.status(404).json({ success: false, message: "Endpoint not found." });
  } catch (error) {
    console.error("DSH notifications:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Internal server error."
    });
  }
}
