(function () {
  "use strict";
  var started = false;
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
    }).catch(function (error) { console.warn("DSH push token registration failed", error); });
  }
  window.dshRegisterPush = async function () {
    if (started) return;
    var cap = window.Capacitor;
    if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) return;
    var plugins = cap.Plugins || {};
    var push = plugins.PushNotifications;
    if (!push) { console.warn("Capacitor PushNotifications plugin is unavailable."); return; }
    started = true;
    try {
      await push.addListener("registration", function (token) { registerToken(token && token.value); });
      await push.addListener("registrationError", function (error) { console.warn("DSH push registration error", error); });
      await push.addListener("pushNotificationReceived", function (notification) {
        window.dispatchEvent(new CustomEvent("dsh:push-received", { detail: notification }));
      });
      await push.addListener("pushNotificationActionPerformed", function (action) {
        window.dispatchEvent(new CustomEvent("dsh:push-opened", { detail: action }));
      });
      var permission = await push.checkPermissions();
      if (permission.receive !== "granted") permission = await push.requestPermissions();
      if (permission.receive === "granted") await push.register();
      else console.info("DSH notifications permission was not granted.");
    } catch (error) {
      started = false;
      console.warn("DSH push initialization failed", error);
    }
  };
})();
