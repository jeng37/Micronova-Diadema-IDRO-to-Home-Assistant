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

// CLEAR LOG – standalone module for ESPHome Web Server v3.
// Clears rendered browser log entries only; no device restart or backend reset.
// No dependency on Micronova or any other custom device code.
(() => {
  'use strict';
  if (window.__esphomeUniversalClearLog) return;
  window.__esphomeUniversalClearLog = true;

  function allOpenRoots() {
    const roots = [document];
    const seen = new Set();

    function walk(root) {
      if (!root || seen.has(root)) return;
      seen.add(root);

      let els = [];
      try {
        els = root.querySelectorAll ? root.querySelectorAll('*') : [];
      } catch (_) {
        els = [];
      }

      for (const el of els) {
        if (el.shadowRoot) {
          roots.push(el.shadowRoot);
          walk(el.shadowRoot);
        }
      }
    }

    walk(document);
    return roots;
  }

  function cleanText(el) {
    return String((el && (el.innerText || el.textContent)) || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function findDebugLogTab() {
    for (const root of allOpenRoots()) {
      let candidates = [];
      try {
        candidates = root.querySelectorAll(
          'button,[role="tab"],a,span,div'
        );
      } catch (_) {
        continue;
      }

      for (const el of candidates) {
        if (cleanText(el) !== 'Debug Log') continue;

        let target = el;
        try {
          target =
            el.closest('button,[role="tab"],a') ||
            el;
        } catch (_) {}

        return target;
      }
    }
    return null;
  }

  function logRowLooksValid(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!/^\d{2}:\d{2}:\d{2}\b/.test(t)) return false;

    // Typische ESPHome-Level-Spalte: [I], [W], [E], [D], [V], [C]
    return /\[(?:I|W|E|D|V|C)\]/.test(t);
  }

  function clearRenderedDebugLog() {
    const rows = new Set();

    for (const root of allOpenRoots()) {
      // Normale Tabellen / ARIA-Rows.
      let obvious = [];
      try {
        obvious = root.querySelectorAll('tr,[role="row"]');
      } catch (_) {
        obvious = [];
      }

      for (const el of obvious) {
        if (logRowLooksValid(cleanText(el))) {
          rows.add(el);
        }
      }

      // Fallback fuer ESPHome-v3-Layouts, die keine echte Tabelle benutzen:
      // Zeit-Zelle suchen und bis zum kleinsten kompletten Log-Row-Container
      // nach oben laufen.
      let nodes = [];
      try {
        nodes = root.querySelectorAll('*');
      } catch (_) {
        nodes = [];
      }

      for (const el of nodes) {
        const own = cleanText(el);
        if (!/^\d{2}:\d{2}:\d{2}$/.test(own)) continue;

        let p = el.parentElement;
        let depth = 0;

        while (p && depth < 6) {
          const txt = cleanText(p);

          if (logRowLooksValid(txt)) {
            // Kleinsten plausiblen Row-Container nehmen.
            rows.add(p);
            break;
          }

          p = p.parentElement;
          depth++;
        }
      }
    }

    let removed = 0;

    // Erst tiefere Elemente entfernen. So wird nicht aus Versehen
    // ein kompletter Log-Container entfernt, wenn darunter echte Rows liegen.
    const ordered = Array.from(rows).sort((a, b) => {
      function depth(el) {
        let d = 0;
        while (el && el.parentElement) {
          d++;
          el = el.parentElement;
        }
        return d;
      }
      return depth(b) - depth(a);
    });

    for (const row of ordered) {
      try {
        if (row && row.isConnected) {
          row.remove();
          removed++;
        }
      } catch (_) {}
    }

    return removed;
  }

  function findExistingClearLogButton() {
    // document.getElementById() sieht NICHT in fremde ShadowRoots hinein.
    // Genau dadurch hat V7 alle 650 ms einen neuen Button erzeugt.
    for (const root of allOpenRoots()) {
      try {
        const b = root.querySelector('#universal-clear-debug-log');
        if (b) return b;
      } catch (_) {}
    }
    return null;
  }

  function removeDuplicateClearLogButtons(keep) {
    let kept = false;

    for (const root of allOpenRoots()) {
      let buttons = [];
      try {
        buttons = root.querySelectorAll('#universal-clear-debug-log');
      } catch (_) {
        buttons = [];
      }

      for (const b of buttons) {
        if (keep && b === keep && !kept) {
          kept = true;
          continue;
        }

        try {
          b.remove();
        } catch (_) {}
      }
    }
  }

  function installClearLogButton() {
    // WICHTIG:
    // Nicht document.getElementById() verwenden, weil der Debug-Tab
    // im ESPHome Webserver v3 innerhalb eines ShadowRoot liegen kann.
    // Wir suchen deshalb rekursiv in ALLEN offenen Roots.
    const existing = findExistingClearLogButton();

    if (existing) {
      // Falls noch alte V7-Duplikate im DOM vorhanden sind:
      // einen behalten, alle anderen sofort entfernen.
      removeDuplicateClearLogButtons(existing);
      return true;
    }

    const debugTab = findDebugLogTab();
    if (!debugTab || !debugTab.parentNode) return false;

    const b = document.createElement('button');
    b.id = 'universal-clear-debug-log';
    b.type = 'button';
    b.textContent = 'ClearLOG';
    b.title = 'Angezeigten Debug Log leeren';

    // Zusatzmarker unabhaengig von ID.
    b.setAttribute('data-universal-clearlog', '1');

    b.style.cssText = [
      'display:inline-flex',
      'align-items:center',
      'justify-content:center',
      'margin-left:8px',
      'min-height:36px',
      'padding:6px 14px',
      'border:1px solid #555',
      'border-radius:7px',
      'background:#292929',
      'color:#fff',
      'cursor:pointer',
      'font:inherit',
      'font-size:14px',
      'vertical-align:middle'
    ].join(';');

    b.addEventListener('mouseenter', () => {
      b.style.background = '#383838';
    });

    b.addEventListener('mouseleave', () => {
      b.style.background = '#292929';
    });

    b.addEventListener('click', () => {
      const removed = clearRenderedDebugLog();

      b.textContent = removed > 0
        ? `ClearLOG ✓ (${removed})`
        : 'ClearLOG ✓';

      b.disabled = true;

      window.setTimeout(() => {
        b.textContent = 'ClearLOG';
        b.disabled = false;
      }, 900);
    });

    try {
      debugTab.parentNode.insertBefore(b, debugTab.nextSibling);
    } catch (_) {
      debugTab.parentNode.appendChild(b);
    }

    // Direkt danach nochmal absichern.
    removeDuplicateClearLogButtons(b);
    return true;
  }

  function start() {
    installClearLogButton();
    window.setInterval(installClearLogButton, 650);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, {once: true});
  } else {
    start();
  }
})();
