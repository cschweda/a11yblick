// "a11yblick in numbers" on the home page: the totals of the project's own
// installation, asked of this site (/figures, passed on by Netlify) when the
// page opens, once a minute, and when it is looked at again. The page was
// built with the totals of that time, and says when they were counted: without
// an answer it keeps them. If none were known then, the section stays out of
// sight until an answer comes.
(function () {
  var section = document.getElementById("figures");
  if (!section || !window.fetch) return;
  var whole = new Intl.NumberFormat("en-US");
  var ZONE = section.dataset.zone;
  var MOMENT = { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: ZONE, timeZoneName: "short" };
  var DAY = { month: "short", day: "numeric", year: "numeric", timeZone: ZONE };
  function moment(id, iso, how) {
    var time = document.getElementById(id);
    time.dateTime = iso;
    time.textContent = new Date(iso).toLocaleString("en-US", how);
  }
  function check() {
    fetch("/figures", { cache: "no-store", credentials: "omit" })
      .then(function (r) { if (!r.ok) throw new Error("no figures"); return r.json(); })
      .then(function (now) {
        var names = ["checks", "pages", "files"];
        if (!names.every(function (n) { return Number.isSafeInteger(now[n]) && now[n] >= 0; }) || isNaN(Date.parse(now.at)) || isNaN(Date.parse(now.since))) throw new Error("not an answer");
        names.forEach(function (n) { document.getElementById("figures-" + n).textContent = whole.format(now[n]); });
        moment("figures-at", now.at, MOMENT);
        moment("figures-since", now.since, DAY);
        section.hidden = false;
      })
      .catch(function () {});
  }
  check();
  function again() { if (document.visibilityState === "visible") check(); }
  setInterval(again, 60000);
  document.addEventListener("visibilitychange", again);
})();
