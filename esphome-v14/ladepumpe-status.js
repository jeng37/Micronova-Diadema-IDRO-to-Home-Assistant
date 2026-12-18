// HK2 Pumpe LDR – existing LED color indicator (unchanged).
(() => {
  function aktualisieren(root) {
    if (!root) return;

    root.querySelectorAll(".entity-row").forEach(row => {
      const name = row.children[1]?.textContent.trim();

      if (name !== "HK2 Pumpe LDR") return;

      const kreis = row.querySelector(
        "iconify-icon.binary_sensor_on, " +
        "iconify-icon.binary_sensor_off"
      );

      if (!kreis) return;

      const an = kreis.classList.contains("binary_sensor_on");

      kreis.style.setProperty(
        "color",
        an ? "#4caf50" : "#f44336",
        "important"
      );

      if (kreis.getAttribute("icon") !== "mdi:circle") {
        kreis.setAttribute("icon", "mdi:circle");
      }

      kreis.setAttribute("title", an ? "Pumpe AN" : "Pumpe AUS");
    });

    root.querySelectorAll("*").forEach(element => {
      if (element.shadowRoot) {
        aktualisieren(element.shadowRoot);
      }
    });
  }

  setInterval(() => aktualisieren(document), 500);
})();
