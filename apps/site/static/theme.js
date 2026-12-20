// a11yblick.com is dark unless the reader chooses light. The choice is kept
// in this browser only. This is the site's one script.
(function () {
  var root = document.documentElement;
  var saved = null;
  try { saved = localStorage.getItem("theme"); } catch (e) {}
  if (saved === "light") root.dataset.theme = "light";
  document.addEventListener("DOMContentLoaded", function () {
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
