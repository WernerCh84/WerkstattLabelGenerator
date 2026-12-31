/* Hell/Dunkel-Ansicht der Oberfläche.
   Läuft im <head> vor dem ersten Zeichnen, damit nichts aufblitzt. Standard ist dunkel (wie der Bildkatalog).
   Der Knopf ◐ in der Kopfleiste schaltet um; die Wahl bleibt in diesem Browser gespeichert.
   Die gedruckten Etiketten sind davon nicht betroffen. */
(function () {
  "use strict";
  var KEY = "WerkstattLabel_Theme";
  var root = document.documentElement;

  function stored() {
    try { return localStorage.getItem(KEY) === "light" ? "light" : "dark"; } catch (e) { return "dark"; }
  }

  function apply(theme) {
    root.setAttribute("data-theme", theme);
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].setAttribute("content", theme === "light" ? "#f3f6f8" : "#151d25");
    var btn = document.getElementById("themeBtn");
    if (btn) {
      btn.setAttribute("aria-pressed", theme === "light" ? "true" : "false");
      btn.title = theme === "light" ? "Dunkel anzeigen" : "Hell anzeigen";
    }
  }

  apply(stored());

  document.addEventListener("DOMContentLoaded", function () {
    apply(stored());
    var btn = document.getElementById("themeBtn");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      try { localStorage.setItem(KEY, next); } catch (e) { /* privater Modus: nur für diese Sitzung */ }
      apply(next);
    });
  });
})();
