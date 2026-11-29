(function () {
  "use strict";
  function token() {
    try { var s = typeof sessionLoad === "function" ? sessionLoad() : null; if (s && s.t) return s.t; } catch (_) {}
    return typeof _adminSessionToken === "string" ? _adminSessionToken : "";
  }
  function el(id) { return document.getElementById(id); }
  function esc(value) { return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) { return ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" })[c]; }); }
  window.openAnnouncementAdmin = async function () {
    if (!window.isAdmin && typeof isAdmin !== "undefined" && !isAdmin) return;
    var modal = el("dshAnnouncementModal");
    if (!modal) return;
    modal.style.display = "flex";
    await loadHistory();
  };
  window.closeAnnouncementAdmin = function () { var modal = el("dshAnnouncementModal"); if (modal) modal.style.display = "none"; };
  async function loadHistory() {
    var list = el("dshAnnouncementHistory");
    if (!list) return;
    list.textContent = "Memuat riwayat...";
    try {
      var response = await fetch("/api/notifications/history", { headers: { Authorization: "Bearer " + token() } });
      var data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Gagal memuat riwayat");
      list.innerHTML = (data.announcements || []).slice(0, 8).map(function (item) {
        return '<div class="border-b border-slate-700 py-2"><div class="font-semibold text-sm">' + esc(item.title) + '</div><div class="text-xs text-slate-300">' + esc(item.message) + '</div><div class="text-[10px] text-slate-400 mt-1">' + esc(item.category) + ' · ' + esc(item.sentAt || "") + ' · terkirim ' + esc(item.sentCount == null ? item.recipientCount || 0 : item.sentCount) + '</div></div>';
      }).join("") || '<div class="text-xs text-slate-400">Belum ada pengumuman.</div>';
    } catch (error) { list.textContent = error.message; }
  }
  window.sendDshAnnouncement = async function () {
    var title = (el("dshAnnouncementTitle").value || "").trim();
    var message = (el("dshAnnouncementMessage").value || "").trim();
    var category = el("dshAnnouncementCategory").value;
    var status = el("dshAnnouncementStatus");
    var button = el("dshAnnouncementSend");
    if (!title || !message) { status.textContent = "Judul dan isi pengumuman wajib diisi."; return; }
    button.disabled = true; status.textContent = "Mengirim ke semua perangkat terdaftar...";
    try {
      var response = await fetch("/api/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token() },
        body: JSON.stringify({ title: title, message: message, category: category })
      });
      var data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Pengiriman gagal");
      status.textContent = "Pengumuman tersimpan. Berhasil: " + data.sent + ", gagal: " + data.failed + ".";
      el("dshAnnouncementTitle").value = ""; el("dshAnnouncementMessage").value = "";
      await loadHistory();
    } catch (error) { status.textContent = "Gagal: " + error.message; }
    finally { button.disabled = false; }
  };
})();
