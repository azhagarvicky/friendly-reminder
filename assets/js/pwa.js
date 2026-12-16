/* ==========================================================================
   Friendly Reminder — install and offline support
   Shared by the landing page and the app. Everything here degrades quietly:
   on a file:// path or a browser without service workers, nothing happens
   and the site carries on exactly as before.
   ========================================================================== */
(function () {
  "use strict";

  var deferred = null;

  /* ---- register the service worker ---- */
  if ("serviceWorker" in navigator &&
      location.protocol !== "file:" &&
      (location.protocol === "https:" || location.hostname === "localhost" ||
       location.hostname === "127.0.0.1")) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {
        /* an intranet on plain HTTP will land here; offline is simply off */
      });
    });
  }

  /* ---- the install button only exists if the browser offers one ---- */
  function buttons() {
    return [].slice.call(document.querySelectorAll("[data-install]"));
  }

  function show(on) {
    buttons().forEach(function (b) { b.hidden = !on; });
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    show(true);
  });

  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest("[data-install]");
    if (!btn) return;
    if (!deferred) { show(false); return; }
    deferred.prompt();
    deferred.userChoice.then(function () {
      deferred = null;
      show(false);
    }, function () {
      deferred = null;
      show(false);
    });
  });

  window.addEventListener("appinstalled", function () {
    deferred = null;
    show(false);
    if (window.SW && SW.ui && SW.ui.toast) {
      SW.ui.toast("Installed. Open Friendly Reminder from your dock or home screen.");
    }
  });
})();
