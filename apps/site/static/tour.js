// The guided tour of the sample reports. Each stop frames one part of the page
// and says, in a sentence or two, what it is. The stops are the elements that
// carry a data-tour attribute; their words are in the page (the list with the
// id "tour-stops"), so the page still explains itself with scripts off.
(function () {
  var stops = [], at = 0, frame = null, card = null, opener = null;

  function gather() {
    stops = [];
    var items = document.querySelectorAll("#tour-stops li");
    for (var i = 0; i < items.length; i++) {
      var target = document.querySelector('[data-tour="' + items[i].getAttribute("data-stop") + '"]');
      if (!target) continue;
      stops.push({ target: target, title: items[i].querySelector("strong").textContent, body: items[i].querySelector("span").textContent });
    }
  }

  function place() {
    if (!frame) return;
    var box = stops[at].target.getBoundingClientRect();
    var pad = 8;
    frame.style.top = box.top + window.scrollY - pad + "px";
    frame.style.left = Math.max(0, box.left + window.scrollX - pad) + "px";
    frame.style.width = Math.min(document.documentElement.clientWidth, box.width + pad * 2) + "px";
    frame.style.height = box.height + pad * 2 + "px";
  }

  function button(text, kind, run) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "tour-btn" + (kind ? " " + kind : "");
    b.textContent = text;
    b.addEventListener("click", run);
    return b;
  }

  function show(index) {
    at = index;
    var stop = stops[at];
    if (card) card.remove();
    // A new element for each stop, which takes focus: a screen reader reads its
    // title, its place in the tour and its text once.
    card = document.createElement("div");
    card.className = "tour-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-labelledby", "tour-title tour-count");
    card.setAttribute("aria-describedby", "tour-body");
    card.tabIndex = -1;
    var head = document.createElement("div");
    head.className = "tour-head";
    var title = document.createElement("h2");
    title.id = "tour-title";
    title.textContent = stop.title;
    var count = document.createElement("p");
    count.id = "tour-count";
    count.textContent = "Stop " + (at + 1) + " of " + stops.length;
    head.appendChild(title);
    head.appendChild(count);
    var body = document.createElement("p");
    body.id = "tour-body";
    body.textContent = stop.body;
    var row = document.createElement("div");
    row.className = "tour-row";
    row.appendChild(button("End tour", "", close));
    var nav = document.createElement("div");
    nav.className = "tour-nav";
    if (at > 0) nav.appendChild(button("Back", "", function () { show(at - 1); }));
    nav.appendChild(at < stops.length - 1 ? button("Next", "tour-next", function () { show(at + 1); }) : button("Done", "tour-next", close));
    row.appendChild(nav);
    card.appendChild(head);
    card.appendChild(body);
    card.appendChild(row);
    card.addEventListener("keydown", keys);
    document.body.appendChild(card);

    var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var top = stop.target.getBoundingClientRect().top + window.scrollY - 24;
    window.scrollTo({ top: Math.max(0, top), behavior: calm ? "auto" : "smooth" });
    place();
    card.focus({ preventScroll: true });
  }

  function keys(event) {
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key === "ArrowRight" && at < stops.length - 1) { show(at + 1); return; }
    if (event.key === "ArrowLeft" && at > 0) { show(at - 1); return; }
    if (event.key !== "Tab") return;
    // Tab stays among the card's buttons while the tour is open.
    var buttons = card.querySelectorAll("button");
    var first = buttons[0], last = buttons[buttons.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === card)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  function open() {
    gather();
    if (!stops.length) return;
    frame = document.createElement("div");
    frame.className = "tour-frame";
    frame.setAttribute("aria-hidden", "true");
    document.body.appendChild(frame);
    window.addEventListener("resize", place);
    show(0);
  }

  function close() {
    window.removeEventListener("resize", place);
    if (frame) frame.remove();
    if (card) card.remove();
    frame = card = null;
    if (opener) opener.focus();
  }

  document.addEventListener("DOMContentLoaded", function () {
    opener = document.getElementById("tour-start");
    if (!opener) return;
    opener.hidden = false;
    opener.addEventListener("click", open);
    if (/[?&]tour=start\b/.test(location.search)) open();
  });
})();
