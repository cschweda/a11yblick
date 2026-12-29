// The bar at the foot of the window: the version and the status of the
// project's own installation, asked of this site (/running, passed on by
// Netlify) when a page opens, once a minute, and when it is looked at again.
// The words and the interval are the app's (apps/web/app/utils/bar.ts);
// apps/web/test/bar.test.ts compares them.
(function () {
  var WORDS = { ok: "Operational", degraded: "Degraded", down: "Outage" };
  var bar = document.querySelector(".bottombar");
  var link = document.getElementById("bar-status");
  if (!bar || !link || !window.fetch) return;
  function show(level, word) {
    link.dataset.level = level;
    document.getElementById("bar-word").textContent = word;
  }
  function check() {
    // 503 is an answer too: the installation says that it is down.
    fetch("/running", { cache: "no-store", credentials: "omit" })
      .then(function (r) { return r.json(); })
      .then(function (now) {
        if (!WORDS[now.status] || !/^\d+\.\d+\.\d+$/.test(now.version)) throw new Error("not an answer");
        show(now.status, WORDS[now.status]);
        document.getElementById("bar-version").textContent = now.version;
        // This page was built from another version than the one that runs: its commit is not the one that runs.
        document.getElementById("bar-commit").hidden = now.version !== bar.dataset.version;
      })
      .catch(function () { show("unknown", "No answer"); });
  }
  check();
  function again() { if (document.visibilityState === "visible") check(); }
  setInterval(again, 60000);
  document.addEventListener("visibilitychange", again);
})();
