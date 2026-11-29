(function () {
  "use strict";
  var push = null;
  var initialized = false;
  var permissionBusy = false;

  function apiBase() { return window.location.origin + "/api/notifications"; }
  function getSessionToken() {
    try {
      if (typeof sessionLoad === "function") {
        var session = sessionLoad();
        if (session && session.t) return session.t;
      }
    } catch (_) {}
    return typeof _adminSessionToken === "string" ? _adminSessionToken : "";
  }
  function registerToken(token) {
    var accessToken = getSessionToken();
    if (!accessToken || !token) return;
    fetch(apiBase() + "/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + accessToken },
      body: JSON.stringify({ token: token })
    }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
    }).catch(function (error) { console.warn("DSH push token registration failed", error); });
  }
  function nativePush() {
    var cap = window.Capacitor;
    if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) return null;
    var plugins = cap.Plugins || {};
    return plugins.PushNotifications || null;
  }
  function ensurePrompt() {
    var old = document.getElementById("dshPushPermissionPrompt");
    if (old) return old;
    var wrap = document.createElement("div");
    wrap.id = "dshPushPermissionPrompt";
    wrap.style.cssText = "position:fixed;inset:0;z-index:2147483646;background:rgba(2,6,23,.82);display:none;align-items:center;justify-content:center;padding:20px;font-family:Arial,sans-serif";
    wrap.innerHTML = '<div style="width:min(390px,100%);background:#111c31;color:#fff;border:1px solid #334155;border-radius:18px;padding:22px;box-shadow:0 20px 60px #0008"><div style="font-size:19px;font-weight:800;margin-bottom:8px">Aktifkan Notifikasi DSH</div><div id="dshPushPromptText" style="font-size:13px;line-height:1.6;color:#cbd5e1">Izinkan notifikasi agar informasi dan pengumuman dari Admin dapat diterima di perangkat ini.</div><button id="dshPushEnableButton" type="button" style="width:100%;margin-top:18px;padding:12px;border:0;border-radius:10px;background:#2563eb;color:white;font-weight:800">Aktifkan Notifikasi</button><div id="dshPushPromptHelp" style="font-size:11px;line-height:1.5;color:#94a3b8;margin-top:12px"></div></div>';
    document.body.appendChild(wrap);
    wrap.querySelector("#dshPushEnableButton").addEventListener("click", requestPermissionFromUser);
    return wrap;
  }
  function showPrompt(message, help) {
    var wrap = ensurePrompt();
    var text = document.getElementById("dshPushPromptText");
    var note = document.getElementById("dshPushPromptHelp");
    var button = document.getElementById("dshPushEnableButton");
    if (text) text.textContent = message || "Izinkan notifikasi agar informasi dan pengumuman dari Admin dapat diterima di perangkat ini.";
    if (note) note.textContent = help || "";
    if (button) button.textContent = "Aktifkan Notifikasi";
    wrap.style.display = "flex";
  }
  function hidePrompt() {
    var wrap = document.getElementById("dshPushPermissionPrompt");
    if (wrap) wrap.style.display = "none";
  }
  async function setupListeners() {
    if (initialized || !push) return;
    initialized = true;
    await push.addListener("registration", function (token) { registerToken(token && token.value); });
    await push.addListener("registrationError", function (error) { console.warn("DSH push registration error", error); });
    await push.addListener("pushNotificationReceived", function (notification) {
      window.dispatchEvent(new CustomEvent("dsh:push-received", { detail: notification }));
    });
    await push.addListener("pushNotificationActionPerformed", function (action) {
      window.dispatchEvent(new CustomEvent("dsh:push-opened", { detail: action }));
    });
  }
  async function checkStatus() {
    if (!push) return "unsupported";
    try {
      var p = await push.checkPermissions();
      return p && p.receive ? p.receive : "prompt";
    } catch (_) { return "prompt"; }
  }
  async function requestPermissionFromUser() {
    if (permissionBusy || !push) return;
    permissionBusy = true;
    var button = document.getElementById("dshPushEnableButton");
    if (button) { button.disabled = true; button.textContent = "Meminta izin..."; }
    try {
      var permission = await push.requestPermissions();
      if (permission && permission.receive === "granted") {
        await push.register();
        hidePrompt();
      } else {
        showPrompt("Izin notifikasi belum diberikan. DSH tidak dapat mengaktifkan notifikasi tanpa persetujuan Android.", "Aktifkan secara manual melalui Pengaturan Android > Aplikasi > DSH Mobile > Notifikasi > Izinkan.");
      }
    } catch (error) {
      showPrompt("Permintaan izin notifikasi tidak berhasil.", "Buka Pengaturan Android > Aplikasi > DSH Mobile > Notifikasi, lalu aktifkan Izinkan.");
      console.warn("DSH notification permission request failed", error);
    } finally {
      permissionBusy = false;
      if (button) { button.disabled = false; button.textContent = "Coba Lagi"; }
    }
  }
  window.dshRegisterPush = async function () {
    push = nativePush();
    if (!push) return;
    try {
      await setupListeners();
      var status = await checkStatus();
      if (status === "granted") {
        await push.register();
        hidePrompt();
      } else {
        showPrompt();
      }
    } catch (error) {
      console.warn("DSH push initialization failed", error);
      showPrompt("Fitur notifikasi belum dapat dimulai pada aplikasi ini.", "Pastikan aplikasi DSH Mobile sudah diperbarui ke versi terbaru.");
    }
  };
})();