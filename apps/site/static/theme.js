// a11yblick.com is dark unless the reader chooses light. The choice is kept
// in this browser only. On a narrow screen the links are behind a Menu button;
// with scripts off they are simply there.
(function () {
  var root = document.documentElement;
  root.dataset.js = "on";
  var saved = null;
  try { saved = localStorage.getItem("theme"); } catch (e) {}
  if (saved === "light") root.dataset.theme = "light";
  document.addEventListener("DOMContentLoaded", function () {
    var menu = document.getElementById("menu");
    var links = document.getElementById("links");
    if (menu && links) {
      var open = function (on) {
        menu.setAttribute("aria-expanded", String(on));
        links.dataset.open = String(on);
      };
      menu.addEventListener("click", function () { open(menu.getAttribute("aria-expanded") !== "true"); });
      document.addEventListener("keydown", function (e) {
        if (e.key !== "Escape" || menu.getAttribute("aria-expanded") !== "true") return;
        var inside = links.contains(document.activeElement);
        open(false);
        if (inside) menu.focus();
      });
    }
    var button = document.getElementById("theme");
    if (!button) return;
    function show() {
      var light = root.dataset.theme === "light";
      button.textContent = light ? "Dark mode" : "Light mode";
    }
    button.hidden = false;
    show();
    button.addEventListener("click", function () {
      var light = root.dataset.theme !== "light";
      if (light) root.dataset.theme = "light"; else delete root.dataset.theme;
      try { localStorage.setItem("theme", light ? "light" : "dark"); } catch (e) {}
      show();
    });
  });
})();
