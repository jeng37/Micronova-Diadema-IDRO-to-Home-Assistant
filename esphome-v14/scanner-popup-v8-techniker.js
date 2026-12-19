(() => {
  'use strict';

  if (window.__micronovaScannerPopupV6LiveStatusColor) return;
  window.__micronovaScannerPopupV6LiveStatusColor = true;

  const START = 'MICRONOVA READ-ONLY SCAN REPORT';
  const END = 'END OF SCAN REPORT';

  let lastReport = '';
  let lastShownReport = '';
  let timer = null;

  // ESPHome Webserver v3 renders parts of the UI, including the Debug Log,
  // inside open Shadow DOM trees. document.body.innerText does NOT reliably
  // contain that text. Walk normal DOM + every open shadowRoot explicitly.
  function collectDeepTextNodes() {
    const out = [];

    function walk(node) {
      if (!node) return;

      if (node.nodeType === Node.TEXT_NODE) {
        const t = String(node.nodeValue || '').replace(/\s+/g, ' ').trim();
        if (t) out.push(t);
        return;
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.shadowRoot) {
          walk(node.shadowRoot);
        }
        for (const child of node.childNodes) {
          walk(child);
        }
        return;
      }

      if (node.nodeType === Node.DOCUMENT_NODE ||
          node.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
        for (const child of node.childNodes) {
          walk(child);
        }
      }
    }

    walk(document);
    return out;
  }

  function extractMessage(text) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';

    const markers = [
      START,
      END,
      'Bereich Index ',
      'Legende:',
      'RAM 0x',
      'EEPROM 0x'
    ];

    let best = -1;
    for (const marker of markers) {
      const p = s.indexOf(marker);
      if (p >= 0 && (best < 0 || p < best)) best = p;
    }

    return best >= 0 ? s.slice(best).trim() : '';
  }

  function buildLatestReport() {
    const nodes = collectDeepTextNodes();
    const relevant = [];

    for (const raw of nodes) {
      const msg = extractMessage(raw);
      if (!msg) continue;

      if (msg === START ||
          msg === END ||
          msg.startsWith('Bereich Index ') ||
          msg.startsWith('Legende:') ||
          /^RAM\s+0x00:[0-9A-F]{2}-[0-9A-F]{2}\s+\|/i.test(msg) ||
          /^EEPROM\s+0x20:[0-9A-F]{2}-[0-9A-F]{2}\s+\|/i.test(msg)) {

        // Avoid directly duplicated wrapper text.
        if (relevant.length === 0 || relevant[relevant.length - 1] !== msg) {
          relevant.push(msg);
        }
      }
    }

    // Neuester START-Header ist immer der aktuelle/letzte Scan.
    let startIndex = -1;
    for (let i = relevant.length - 1; i >= 0; i--) {
      if (relevant[i] === START) {
        startIndex = i;
        break;
      }
    }
    if (startIndex < 0) return '';

    // Nicht ueber einen spaeteren START hinaus lesen.
    let nextStart = relevant.length;
    for (let i = startIndex + 1; i < relevant.length; i++) {
      if (relevant[i] === START) {
        nextStart = i;
        break;
      }
    }

    const candidate = relevant.slice(startIndex, nextStart);

    let rangeLine = '';
    for (const line of candidate) {
      if (line.startsWith('Bereich Index ')) {
        rangeLine = line;
        break;
      }
    }
    if (!rangeLine) return '';

    const m = rangeLine.match(/^Bereich Index\s+(\d+)\.\.(\d+)/);
    if (!m) return '';

    const rangeStart = Number(m[1]);
    const rangeEnd = Number(m[2]);
    if (!Number.isFinite(rangeStart) ||
        !Number.isFinite(rangeEnd) ||
        rangeEnd < rangeStart) {
      return '';
    }

    // Erwartete 16er-Datenzeilen berechnen; RAM/EEPROM-Grenze beachten.
    function expectedBlocks(a, b) {
      let count = 0;
      let p = a;
      while (p <= b) {
        const memEnd = p < 256 ? 255 : 511;
        let e = p + 15;
        if (e > b) e = b;
        if (e > memEnd) e = memEnd;
        count++;
        p = e + 1;
      }
      return count;
    }

    const expected = expectedBlocks(rangeStart, rangeEnd);

    // Datenzeilen nach Adress-Prefix deduplizieren.
    const data = [];
    const seen = new Set();

    for (const line of candidate) {
      if (!/^RAM\s+0x00:/i.test(line) &&
          !/^EEPROM\s+0x20:/i.test(line)) {
        continue;
      }

      const keyMatch =
        line.match(/^(RAM|EEPROM)\s+0x(?:00|20):([0-9A-F]{2})-([0-9A-F]{2})/i);
      const key = keyMatch ? keyMatch[0].toUpperCase() : line;

      if (!seen.has(key)) {
        seen.add(key);
        data.push(line);
      }
    }

    const hasEnd = candidate.includes(END);

    // Vollstaendig ist der Bericht, wenn entweder END vorhanden ist
    // ODER alle fuer den gewaehlten Bereich erwarteten Datenzeilen da sind.
    // Damit reicht auch ein verlorener END-Marker nicht mehr, um den
    // "LETZTEN SCAN ANZEIGEN"-Button unbrauchbar zu machen.
    if (!hasEnd && data.length < expected) return '';
    if (data.length < expected) return '';

    const header = candidate.filter(
      (line) =>
        line === START ||
        line.startsWith('Bereich Index ') ||
        line.startsWith('Legende:')
    );

    return [
      '============================================================',
      ...header,
      ...data,
      END,
      '============================================================'
    ].join('\n');
  }

  function ensureModal() {
    let wrap = document.getElementById('micronova-scan-modal-v5-fix5');
    if (wrap) return wrap;

    wrap = document.createElement('div');
    wrap.id = 'micronova-scan-modal-v5-fix5';
    wrap.style.cssText = [
      'display:none',
      'position:fixed',
      'inset:0',
      'z-index:2147483647',
      'background:rgba(0,0,0,.74)',
      'padding:18px',
      'box-sizing:border-box',
      'overflow:auto'
    ].join(';');

    const panel = document.createElement('div');
    panel.style.cssText = [
      'max-width:1280px',
      'margin:18px auto',
      'background:#151515',
      'color:#f2f2f2',
      'border:1px solid #555',
      'border-radius:10px',
      'padding:18px',
      'box-sizing:border-box',
      'box-shadow:0 14px 45px rgba(0,0,0,.58)',
      'font-family:Arial,sans-serif'
    ].join(';');

    const title = document.createElement('div');
    title.textContent = 'Micronova Scan fertig – letzter vollständiger Bericht';
    title.style.cssText = 'font-size:21px;font-weight:700;margin-bottom:8px';

    const subtitle = document.createElement('div');
    subtitle.textContent =
      'Der komplette gewählte Bereich wurde gelesen. Du kannst das Log direkt kopieren oder als TXT speichern.';
    subtitle.style.cssText =
      'font-size:14px;color:#c9c9c9;margin-bottom:12px';

    const area = document.createElement('textarea');
    area.id = 'micronova-scan-report-v5-fix5';
    area.readOnly = true;
    area.spellcheck = false;
    area.style.cssText = [
      'display:block',
      'width:100%',
      'min-height:520px',
      'box-sizing:border-box',
      'resize:vertical',
      'background:#080808',
      'color:#e9e9e9',
      'border:1px solid #555',
      'border-radius:6px',
      'padding:12px',
      'font:13px/1.48 monospace',
      'white-space:pre',
      'overflow:auto'
    ].join(';');

    const status = document.createElement('div');
    status.id = 'micronova-scan-status-v5-fix5';
    status.style.cssText =
      'min-height:20px;margin-top:8px;font-size:13px;color:#bdbdbd';

    const actions = document.createElement('div');
    actions.style.cssText =
      'display:flex;gap:10px;flex-wrap:wrap;margin-top:10px';

    function makeButton(label) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = [
        'min-height:42px',
        'padding:8px 15px',
        'border:1px solid #686868',
        'border-radius:6px',
        'background:#292929',
        'color:#fff',
        'cursor:pointer',
        'font-size:14px'
      ].join(';');
      return b;
    }

    const copy = makeButton('LOG KOPIEREN');
    const save = makeButton('ALS TXT SPEICHERN');
    const close = makeButton('SCHLIESSEN');

    copy.addEventListener('click', async () => {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(area.value);
        } else {
          area.focus();
          area.select();
          const ok = document.execCommand('copy');
          area.setSelectionRange(0, 0);
          if (!ok) throw new Error('copy failed');
        }
        status.textContent = 'Kompletter Scan-Bericht wurde kopiert.';
      } catch (_) {
        status.textContent =
          'Automatisches Kopieren nicht möglich – Textfeld markieren und manuell kopieren.';
      }
    });

    save.addEventListener('click', () => {
      const blob = new Blob([area.value], {type:'text/plain;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      a.href = url;
      a.download = `micronova-scan-${stamp}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = 'TXT-Datei wurde erstellt.';
    });

    close.addEventListener('click', () => {
      wrap.style.display = 'none';
    });

    wrap.addEventListener('click', (ev) => {
      if (ev.target === wrap) wrap.style.display = 'none';
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && wrap.style.display !== 'none') {
        wrap.style.display = 'none';
      }
    });

    actions.append(copy, save, close);
    panel.append(title, subtitle, area, status, actions);
    wrap.append(panel);
    document.body.append(wrap);
    return wrap;
  }

  function showReport(report) {
    lastReport = report;
    if (!window.dispatchEvent(new CustomEvent("micronova-scan-report", {detail:report,cancelable:true}))) return;
    const wrap = ensureModal();
    const area = wrap.querySelector('#micronova-scan-report-v5-fix5');
    const status = wrap.querySelector('#micronova-scan-status-v5-fix5');
    area.value = report;
    area.scrollTop = 0;
    status.textContent = '';
    if (document.getElementById('tech-v2-panel')?.style.display !== 'block') wrap.style.display = 'block';
  }

  function installReopenButton() {
    if (document.getElementById('micronova-reopen-scan-v5-fix5')) return;

    const b = document.createElement('button');
    b.id = 'micronova-reopen-scan-v5-fix5';
    b.type = 'button';
    b.textContent = 'LETZTEN SCAN ANZEIGEN';
    b.style.cssText = [
      'position:fixed',
      'right:16px',
      'bottom:16px',
      'z-index:2147483000',
      'min-height:42px',
      'padding:8px 14px',
      'border:1px solid #666',
      'border-radius:6px',
      'background:#242424',
      'color:#fff',
      'cursor:pointer',
      'font-size:13px'
    ].join(';');

    b.addEventListener('click', () => {
      const report = buildLatestReport();
      if (report) {
        lastReport = report;
        lastShownReport = report;
        showReport(report);
        return;
      }
      if (lastReport) {
        showReport(lastReport);
        return;
      }

      const old = b.textContent;
      b.textContent = 'KEIN KOMPLETTER SCAN IM DEBUG LOG';
      b.disabled = true;
      setTimeout(() => {
        b.textContent = old;
        b.disabled = false;
      }, 1800);
    });

    document.body.appendChild(b);
  }

  function inspect() {
    if (document.visibilityState === 'hidden') return;

    const report = buildLatestReport();
    if (!report) return;

    lastReport = report;
    if (report !== lastShownReport) {
      lastShownReport = report;
      showReport(report);
    }
  }

  function requestSystemStatusOnce() {
    // The web-server log is live-only; boot lines that happened before
    // the browser connected are not replayed. Ask the device for one
    // compact current status snapshot after the normal UI/SSE is ready.
    window.setTimeout(() => {
      fetch('/button/' + encodeURIComponent('SYSTEM STATUS LOG') + '/press', {
        method: 'POST'
      }).catch(() => {});
    }, 2500);
  }


  // ==========================================================
  // DEBUG LOG -> CLEARLOG
  //
  // ESPHome Webserver v3 kann die Debug-Log-UI in offenen
  // Shadow-DOMs rendern. Deshalb suchen wir den "Debug Log"-Tab
  // rekursiv und setzen CLEARLOG direkt daneben.
  //
  // Der Button leert NUR die bereits im Browser dargestellten
  // Logzeilen. Das ESP32 wird NICHT neu gestartet und es wird
  // KEINE zweite EventSource / Socket-Verbindung erzeugt.
  // Neue Logzeilen laufen danach normal weiter.
  // ==========================================================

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
    // Falls gerade ein kompletter Scanner-Bericht sichtbar ist,
    // vorher im JS-Speicher sichern. So bleibt "LETZTEN SCAN ANZEIGEN"
    // auch nach CLEARLOG nutzbar.
    try {
      const report = buildLatestReport();
      if (report) {
        lastReport = report;
        lastShownReport = report;
      }
    } catch (_) {}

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
        const b = root.querySelector('#micronova-clear-debug-log');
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
        buttons = root.querySelectorAll('#micronova-clear-debug-log');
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
    b.id = 'micronova-clear-debug-log';
    b.type = 'button';
    b.textContent = 'ClearLOG';
    b.title = 'Angezeigten Debug Log leeren';

    // Zusatzmarker unabhaengig von ID.
    b.setAttribute('data-micronova-clearlog', '1');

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

  // ==========================================================
  // MICRONOVA OFENSTATUS - LIVE + FARBE
  //
  // V2 (06.12.2026): Quelle ist jetzt der Eintrag "Ofenstatus LIVE"
  // (wochenplan.yaml, RAM 0x21 + Modulation). Der alte "Stove status"
  // kennt kein H-OFF / keine Modulation und dient nur noch als Ersatz,
  // falls "Ofenstatus LIVE" (noch) nicht auf der Seite steht.
  //
  // Keine zusaetzliche Netzwerkverbindung:
  // Wir lesen ausschliesslich den von ESPHome bereits live
  // aktualisierten DOM / Shadow-DOM aus.
  // ==========================================================

  const STOVE_STATUS_STYLES = [
    {name:'No ignition alarm', fg:'#ffffff', bg:'#7f1d1d', border:'#ef4444', icon:'⚠'},
    {name:'No pellets alarm',  fg:'#ffffff', bg:'#7f1d1d', border:'#ef4444', icon:'⚠'},
    {name:'Undefined alarm',   fg:'#ffffff', bg:'#7f1d1d', border:'#ef4444', icon:'⚠'},
    {name:'Brazier Cleaning',  fg:'#111111', bg:'#facc15', border:'#fde047', icon:'●'},
    {name:'Final Cleaning',    fg:'#111111', bg:'#facc15', border:'#fde047', icon:'●'},
    {name:'Pellets loading',   fg:'#111111', bg:'#fb923c', border:'#fdba74', icon:'●'},
    {name:'Ignition',          fg:'#111111', bg:'#fb923c', border:'#fdba74', icon:'●'},
    {name:'Start',             fg:'#111111', bg:'#fb923c', border:'#fdba74', icon:'●'},
    {name:'Modulation',        fg:'#ffffff', bg:'#15803d', border:'#4ade80', icon:'●'},
    {name:'H-OFF',             fg:'#ffffff', bg:'#15803d', border:'#4ade80', icon:'●'},
    {name:'Standby',           fg:'#ffffff', bg:'#15803d', border:'#4ade80', icon:'●'},
    {name:'Working',           fg:'#ffffff', bg:'#b91c1c', border:'#f87171', icon:'●'},
    {name:'Off',               fg:'#ffffff', bg:'#4b5563', border:'#9ca3af', icon:'●'},
    {name:'Unbekannt',         fg:'#ffffff', bg:'#6d28d9', border:'#a78bfa', icon:'?'}
  ];

  function normalizeUiText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function findStatusInText(text) {
    const t = normalizeUiText(text);
    if (!t) return null;

    // Reihenfolge ist wichtig: z.B. H-OFF vor Off.
    for (const def of STOVE_STATUS_STYLES) {
      if (t.toLowerCase().includes(def.name.toLowerCase())) {
        return def;
      }
    }
    return null;
  }

  function findStatusDomByLabel(labelLower) {
    let best = null;
    const labelRe = new RegExp(labelLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');

    for (const root of allOpenRoots()) {
      let elements = [];
      try {
        elements = root.querySelectorAll('*');
      } catch (_) {
        elements = [];
      }

      for (const el of elements) {
        // Eigenes Badge / eigenes Popup niemals als Quelle verwenden.
        try {
          if (el.closest && (el.closest('#micronova-live-stove-status') ||
                             el.closest('#micronova-scan-modal-v5-fix5') ||
                             el.closest('#tech-v2-panel'))) continue;
        } catch (_) {}

        const ownText = normalizeUiText(el.textContent);
        if (!ownText || !ownText.toLowerCase().includes(labelLower)) continue;

        // Vom Label aus den kleinsten Container suchen, der auch einen
        // bekannten Statuswert enthaelt. So vermeiden wir ganze Seitencontainer.
        let node = el;
        for (let depth = 0; depth < 7 && node; depth++, node = node.parentElement) {
          const text = normalizeUiText(node.textContent);
          const rest = text.replace(labelRe, '');
          const def = findStatusInText(rest);
          if (!def) continue;

          // Bei "Unbekannt (11)" die Zahl mit anzeigen.
          let shown = def.name;
          if (def.name === 'Unbekannt') {
            const m = rest.match(/Unbekannt\s*\(\s*-?\d+\s*\)/i);
            if (m) shown = m[0];
          }

          const score = text.length;
          // Nur eine einzelne Zeile einfaerben, nie ganze Karten/Seitenbereiche.
          if (score > 160) break;
          if (!best || score < best.score) {
            best = {container: node, status: def, shown, score};
          }
          break;
        }
      }
    }

    return best;
  }

  function findStoveStatusDom() {
    // 1) Neuer Live-Status (kennt H-OFF + Modulation)
    const live = findStatusDomByLabel('ofenstatus live');
    if (live) return live;
    // 2) Ersatz: alter "Stove status"
    return findStatusDomByLabel('stove status');
  }

  function ensureLiveStatusBadge() {
    let badge = document.getElementById('micronova-live-stove-status');
    if (badge) return badge;

    badge = document.createElement('div');
    badge.id = 'micronova-live-stove-status';
    badge.setAttribute('aria-live', 'polite');
    badge.style.cssText = [
      'position:fixed',
      'top:72px',
      'right:16px',
      'z-index:2147482500',
      'min-width:190px',
      'max-width:calc(100vw - 32px)',
      'padding:10px 14px',
      'border:2px solid #777',
      'border-radius:10px',
      'background:#303030',
      'color:#fff',
      'box-shadow:0 4px 16px rgba(0,0,0,.35)',
      'font-family:inherit',
      'pointer-events:none',
      'transition:background .18s ease,border-color .18s ease,color .18s ease'
    ].join(';');

    const label = document.createElement('div');
    label.textContent = 'OFENSTATUS LIVE';
    label.style.cssText = [
      'font-size:10px',
      'font-weight:700',
      'letter-spacing:.08em',
      'opacity:.82',
      'margin-bottom:3px'
    ].join(';');

    const value = document.createElement('div');
    value.id = 'micronova-live-stove-status-value';
    value.textContent = 'Warte auf Status …';
    value.style.cssText = [
      'font-size:17px',
      'font-weight:800',
      'line-height:1.2',
      'white-space:nowrap'
    ].join(';');

    badge.append(label, value);
    document.body.appendChild(badge);
    return badge;
  }

  function styleExistingStoveStatusRow(found) {
    if (!found || !found.container || !found.status) return;

    const {container, status} = found;

    try {
      container.style.borderLeft = `5px solid ${status.border}`;
      container.style.borderRadius = '8px';
      container.style.background = `${status.bg}22`;
      container.style.transition = 'background .18s ease,border-color .18s ease';

      // Den eigentlichen Statuswert hervorheben, sofern wir ihn als kleines
      // Textelement finden. Label "Stove status" bleibt neutral lesbar.
      const stack = [container];
      const seen = new Set();
      while (stack.length) {
        const n = stack.pop();
        if (!n || seen.has(n)) continue;
        seen.add(n);

        if (n.nodeType === Node.ELEMENT_NODE) {
          const txt = normalizeUiText(n.textContent);
          if (txt.toLowerCase() === status.name.toLowerCase()) {
            n.style.color = status.border;
            n.style.fontWeight = '800';
          }
          if (n.shadowRoot) stack.push(n.shadowRoot);
          for (const child of n.children || []) stack.push(child);
        } else if (n.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
          for (const child of n.children || []) stack.push(child);
        }
      }
    } catch (_) {}
  }

  function updateLiveStoveStatus() {
    const badge = ensureLiveStatusBadge();
    const value = badge.querySelector('#micronova-live-stove-status-value');
    const found = findStoveStatusDom();

    if (!found || !found.status) {
      if (value) value.textContent = 'Warte auf Status …';
      badge.style.background = '#303030';
      badge.style.borderColor = '#777';
      badge.style.color = '#fff';
      return;
    }

    const status = found.status;
    if (value) value.textContent = `${status.icon} ${(found.shown || status.name).toUpperCase()}`;
    badge.style.background = status.bg;
    badge.style.borderColor = status.border;
    badge.style.color = status.fg;

    styleExistingStoveStatusRow(found);
  }

  function ready() {
    ensureModal();
    installReopenButton();
    installClearLogButton();
    requestSystemStatusOnce();
    ensureLiveStatusBadge();
    updateLiveStoveStatus();

    // NO EventSource and NO extra socket.
    // Poll only the already-rendered DOM/Shadow-DOM content.
    if (timer === null) {
      timer = window.setInterval(() => {
        inspect();
        installClearLogButton();
        updateLiveStoveStatus();
      }, 350);
    }

    // Alte V7-Duplikate ggf. nach vollstaendigem Shadow-DOM-Rendern
    // nochmals bereinigen.
    window.setTimeout(() => {
      const keep = findExistingClearLogButton();
      if (keep) removeDuplicateClearLogButtons(keep);
    }, 1500);

    inspect();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ready, {once:true});
  } else {
    ready();
  }
})();
// ============================================================
// TECHNIKERMENUE V8 - DIADEMA IDRO
//
// Lesen:     beliebiges RAM-/EEPROM-Byte live, kompletter 512er-Scan,
//            Zaehler/Alarm/Uhr-Dekodierung (OpenXtraflame-Kandidaten).
// Schreiben: NUR EEPROM, NUR auf Parameter mit bestaetigter Zuordnung,
//            auch im Betrieb (wie am Display), NUR mit Schreibfreigabe
//            und nach EEPROM-Backup. Der ESP32 prueft alles noch einmal
//            selbst (techniker.yaml) und liest jeden Write zurueck.
//
// Zuordnungen (Menuepunkt -> EEPROM-Adresse) werden im Browser
// gespeichert (localStorage) und koennen als JSON exportiert werden.
// ============================================================
(() => {
'use strict';

const MAP_KEY = 'micronova-tech-map-v1';
const JOURNAL_KEY = 'micronova-tech-journal-v1';

const ESP = {
  command: 'Tech Auftrag',
  execute: 'TECH AUFTRAG AUSFUEHREN',
  result: 'Techniker Ergebnis',
  enable: 'Techniker Schreibfreigabe',
  diag: 'Techniker Diagnose Live'
};

// ---------- kleine Helfer ----------
const hex = (n) => (n === undefined || n === null || n < 0) ? '—' : Number(n).toString(16).toUpperCase().padStart(2, '0');
const enc = encodeURIComponent;
function el(tag, props, ...children) {
  const e = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e) e[k] = v;
      else e.setAttribute(k, v);
    }
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return e;
}
const BTN = 'padding:8px 11px;margin:3px;border:1px solid #686868;border-radius:6px;background:#292929;color:#fff;cursor:pointer;font:inherit;font-size:14px';
const BTN_SMALL = 'padding:4px 8px;margin:2px;border:1px solid #686868;border-radius:5px;background:#292929;color:#fff;cursor:pointer;font-size:12px';
const BOX = 'background:#1f1f1f;border:1px solid #3a3a3a;border-radius:7px;padding:12px;margin:12px 0';
const button = (text, fn, style) => el('button', {type: 'button', style: style || BTN, onclick: fn}, text);

function loadJSON(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v ?? fallback; } catch (_) { return fallback; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; }
}
function download(name, data, type) {
  const u = URL.createObjectURL(new Blob([data], {type: type || 'text/plain;charset=utf-8'}));
  const a = el('a', {href: u, download: name});
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Ofenstatus / Alarmcodes ----------
const STOVE_STATES = ['Off', 'Start', 'Pellets loading', 'Ignition', 'Working', 'Brazier Cleaning',
  'Final Cleaning', 'Standby', 'No pellets alarm', 'No ignition alarm', 'Undefined alarm'];
const stoveStateText = (v) => v < 0 ? 'unbekannt' : (STOVE_STATES[v] ? `${STOVE_STATES[v]} (${v})` : `Unbekannt (${v})`);

// OpenXtraflame REGISTRES.md, Spalte I_IDRO (Black-Label-Tabelle). Kandidat fuer RAM 0x33.
const ALARMS_IDRO = {
  0x00: 'kein Alarm', 0x01: 'Abgassonde', 0x02: 'Abgas zu heiss', 0x03: 'Abgassonde Kurzschluss',
  0x04: 'Saugzug defekt', 0x08: 'Zuendung fehlgeschlagen', 0x10: 'Flamme erloschen', 0x20: 'Unterdruck',
  0x81: 'Wassersonde', 0x82: 'Wasser-Uebertemperatur', 0x88: 'Wasserdruck zu niedrig', 0x90: 'Boilersonde',
  0x98: 'Wasserdruck zu hoch', 0xA0: 'Puffersonde', 0xC2: 'Umwaelzpumpe: Schnittstelle',
  0xC3: 'Umwaelzpumpe: Uebertemperatur', 0xC4: 'Umwaelzpumpe: Stopp', 0xC5: 'Umwaelzpumpe: Stopp 2',
  0xC6: 'Umwaelzpumpe: blockiert', 0xC7: 'Umwaelzpumpe: Durchfluss', 0xC9: 'Schneckenansteuerung',
  0xFF: 'Zuendung nach Stromausfall'
};

// ---------- Originalwerte (EEPROM-Backup Diadema IDRO, 14.12.2026 09:57) ----------
// Fest eingebaut, damit Originale auf jedem Geraet und nach jedem Neustart da sind.
// Korrekturen (am Display bestaetigt) stehen bei den Parametern als "orig" und haben Vorrang.
const ORIGINAL_EEPROM_HEX = '4A141815518CAF5FBE14181C463E3246320A120C41623D141E231E01011E2B55BEBEBE230041060C0F010101010200010006010F05070909090900009600000000000009010000491000FF06843027000000000100004B9090000000000000004B9090000000000000004B9090000000000000004BFF0004FFFFFFFF0050FF013C0A0A00030190FF90FFFFFFFFFF0AF015BE02230A08041E233C0A3C001C315005030564553C031E7800010001020505FFFFFFFFFFFFFF000100000000FFFFFF1F091D13340C0E060C0D0807060502DF820150001A000A0002003107011D24801010101090001406083B24052405A10004181818181804010109581108012580';
const ORIGINAL_EEPROM = Array.from({length: 256}, (_, i) => parseInt(ORIGINAL_EEPROM_HEX.substr(i * 2, 2), 16));

// ---------- Registerwissen fuer die Scan-Tabelle ----------
// conf: 'ok' = bei dir bestaetigt, 'ox' = OpenXtraflame-Kandidat (nicht an der IDRO geprueft)
const KNOWN = {
  RAM: {
    0x01: ['Wassertemperatur', 'ok', (v) => v / 2 + ' °C'],
    0x21: ['Ofenstatus', 'ok', stoveStateText],
    0x37: ['Luefterdrehzahl', 'ok', (v) => (v === 0 ? 0 : v * 10 + 240) + ' U/min'],
    0x5A: ['Abgastemperatur', 'ok', (v) => v + ' °C'],
    0x1D: ['Numerischer Eingabewert (beobachtet)', 'ok', String],
    0x02: ['Abgastemperatur −30 (OX)', 'ox', (v) => (v + 30) + ' °C'],
    0x33: ['Alarmcode (OX)', 'ox', (v) => ALARMS_IDRO[v] || ('unbekannt 0x' + hex(v))],
    0x34: ['Leistung real (OX: v÷4+1)', 'ox', (v) => 'P' + (Math.floor(v / 4) + 1)],
    0x3C: ['Wasserdruck (jeng37)', 'ox', String],
    0x6C: ['Wasser-Ruecklauf (OX: ×0,5)', 'ox', (v) => v / 2 + ' °C'],
    0xE8: ['Steuerregister EIN/AUS (OX) – NICHT schreiben', 'ox', String]
  },
  EEPROM: {
    0x0C: ['H2O-Solltemperatur', 'ok', (v) => v + ' °C'],
    0x85: ['Leistungsstufe', 'ok', String],
    0xF8: ['Uhr: Wochentag', 'ok', String],
    0xF9: ['Uhr: Stunde (BCD)', 'ok', (v) => hex(v)],
    0xFA: ['Uhr: Minute (BCD)', 'ok', (v) => hex(v)],
    0xFB: ['Uhr: Tag (OX)', 'ox', (v) => hex(v)],
    0xFC: ['Uhr: Monat (OX)', 'ox', (v) => hex(v)],
    0xFD: ['Uhr: Jahr (OX)', 'ox', (v) => hex(v)],
    0x4D: ['Chrono 1 Start (OX, ×10 min)', 'ox', (v) => fmtTenMin(v)],
    0x4E: ['Chrono 1 Stopp (OX, ×10 min)', 'ox', (v) => fmtTenMin(v)],
    0x57: ['Chrono 2 Start (OX)', 'ox', (v) => fmtTenMin(v)],
    0x58: ['Chrono 2 Stopp (OX)', 'ox', (v) => fmtTenMin(v)],
    0x61: ['Chrono 3 Start (OX)', 'ox', (v) => fmtTenMin(v)],
    0x62: ['Chrono 3 Stopp (OX)', 'ox', (v) => fmtTenMin(v)],
    0x6B: ['Chrono 4 Start (OX)', 'ox', (v) => fmtTenMin(v)],
    0x6C: ['Chrono 4 Stopp (OX)', 'ox', (v) => fmtTenMin(v)]
  }
};
function fmtTenMin(v) {
  if (v > 144) return String(v);
  const m = v * 10;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
[['D0', 'Stunden P1'], ['D2', 'Stunden P2'], ['D4', 'Stunden P3'], ['D6', 'Stunden P4'], ['D8', 'Stunden P5'],
 ['EA', 'Stunden gesamt'], ['EE', 'Zuendungen']].forEach(([a, n]) => {
  const i = parseInt(a, 16);
  KNOWN.EEPROM[i] = [n + ' LSB (OX)', 'ox', String];
  KNOWN.EEPROM[i + 1] = [n + ' MSB (OX)', 'ox', String];
});

// ---------- Menuestruktur (Extraflame Technisches Handbuch 00227596, Code A0) ----------
// name/unit/example aus dem Handbuch. Die Beispielwerte sind laut Handbuch
// "à titre illustratif" - KEINE Sollwerte fuer deinen Ofen. EEPROM-Adressen
// enthaelt das Handbuch nicht; sie werden per Zuordnungs-Assistent ermittelt.
const range = (prefix, n) => Array.from({length: n}, (_, i) => prefix + String(i).padStart(2, '0'));
const P = (code, name, unit, example, extra) => ({code, name: name || code, unit: unit || '', example: example ?? '', ...(extra || {})});
const GROUPS = [
  {id: 'USER', name: 'Bestätigte Benutzerparameter (Diadema IDRO)', zone: 'safe', params: [
    P('H2O', 'H2O-Solltemperatur', '°C', '', {fixed: {addr: 0x0C, factor: 1, offset: 0, min: 65, max: 80, status: 'ok', note: 'bestätigt (jeng37 Diadema IDRO + eigene YAML); Grenzen laut OX I_IDRO'}}),
    P('PWR', 'Leistungsstufe', '', '', {fixed: {addr: 0x85, factor: 1, offset: 0, min: 1, max: 5, status: 'ok', note: 'bestätigt (jeng37 Diadema IDRO + eigene YAML)'}})
  ]},
  {id: 'PG', name: 'Paramètres généraux (PG)', zone: 'combustion', params: [
    P('PG00', '', '', '60', {fixed: {orig: 75, addr: 0x00, factor: 4, offset: 0, min: 240, max: 360, status: 'ok', note: 'am Display bestätigt (300 = roh 75)'}}), P('PG01', 'Schnecke Zündung (Vis allumage)', 's', '0,6', {fixed: {orig: 20, addr: 0x01, factor: 0.025, offset: 0, min: 0.3, max: 0.7, status: 'ok', note: 'am Display bestätigt (0,500 = roh 20)'}}), P('PG02', 'Schnecke', 's', '0,6', {fixed: {addr: 0x02, factor: 0.025, offset: 0, min: 0.3, max: 1.5, status: 'guess', note: 'Adresse nach Reihenfolge; ×0,025 s wie PG01'}}),
    P('PG03', 'Schnecke (Pellet) P1', 's', '0,6', {fixed: {addr: 0x03, factor: 0.025, offset: 0, min: 0.3, max: 1.5, status: 'guess', note: 'Adresse nach Reihenfolge; ×0,025 s wie PG01'}}), P('PG04', 'Schnecke (Pellet) P5', 's', '1,6', {fixed: {addr: 0x04, factor: 0.025, offset: 0, min: 1, max: 3, status: 'guess', note: 'Adresse nach Reihenfolge; ×0,025 s wie PG01'}}),
    P('PG05', 'Saugzug Zündung (ON)', 'U/min', '1680', {fixed: {addr: 0x05, factor: 10, offset: 0, min: 1000, max: 2500, status: 'guess', note: 'Adresse nach Reihenfolge; ×10 U/min vermutet'}}), P('PG06', '', 'U/min', '1860', {fixed: {addr: 0x06, factor: 10, offset: 0, min: 1000, max: 2500, status: 'guess', note: 'Adresse nach Reihenfolge; ×10 U/min vermutet'}}),
    P('PG07', 'Saugzug P1', 'U/min', '1380', {fixed: {addr: 0x07, factor: 10, offset: 0, min: 700, max: 2500, status: 'guess', note: 'Adresse nach Reihenfolge; ×10 U/min vermutet'}}), P('PG08', 'Saugzug P5', 'U/min', '1920', {fixed: {addr: 0x08, factor: 10, offset: 0, min: 1000, max: 2500, status: 'guess', note: 'Adresse nach Reihenfolge; ×10 U/min vermutet'}}),
    P('PG09', '', '', '180', {fixed: {addr: 0x09, factor: 1, offset: 0, min: 0, max: 255, status: 'guess', note: 'Adresse nach Reihenfolge; Faktor unbekannt → Rohwert'}}), P('PG10', '', '', '200', {fixed: {addr: 0x0A, factor: 1, offset: 0, min: 0, max: 255, status: 'guess', note: 'Adresse nach Reihenfolge; Faktor unbekannt → Rohwert'}}), P('PG11', '', '', '200', {fixed: {addr: 0x0B, factor: 1, offset: 0, min: 0, max: 255, status: 'guess', note: 'Adresse nach Reihenfolge; Faktor unbekannt → Rohwert'}}),
    P('PG12', 'H2O-Solltemperatur', '°C', '65', {fixed: {addr: 0x0C, factor: 1, offset: 0, min: 65, max: 80, status: 'ok', note: '= 0x0C, bestätigt'}}), P('PG13', '', '', '125', {fixed: {addr: 0x0D, factor: 1, offset: 0, min: 0, max: 255, status: 'guess', note: 'Adresse nach Reihenfolge; Faktor unbekannt → Rohwert'}}),
    P('PG14', 'Delta T OFF', '', '2', {zone: 'safe', fixed: {addr: 0x0E, factor: 1, offset: 0, min: 0, max: 255, status: 'guess', note: 'Adresse nach Reihenfolge; Faktor unbekannt → Rohwert'}}), P('PG15', 'Delta T ON', '', '2', {zone: 'safe', fixed: {addr: 0x0F, factor: 1, offset: 0, min: 0, max: 255, status: 'guess', note: 'Adresse nach Reihenfolge; Faktor unbekannt → Rohwert'}})
  ]},
  {id: 'PF', name: 'Paramètres d’usine (PF)', zone: 'combustion', params: [
    P('PF00', '', '', '10'), P('PF01', '', '', '15'), P('PF02', '', '', '05'),
    P('PF03', 'Schnecke Zündung (Pellet-Zündladung)', '', '110'), P('PF04', '', '', '280'),
    P('PF05', '', '', 'OFF'), P('PF06', '', '', '55'), P('PF07', '', '', '85'), P('PF08', '', '', '40'),
    P('PF09', '', '', '30'), P('PF10', '', '', '1'), P('PF11', '', '', '31'), P('PF12', '', '', '1920'),
    P('PF13', '', '', '0,6'), P('PF14', '', '', '1'), P('PF15', '', '', '1920'), P('PF16', '', '', '1920'),
    P('PF17', '', '', '1920'), P('PF18', '', '', '220'), P('PF19', '', '', '00'), P('PF20', '', '', '1680')
  ]},
  {id: 'PI', name: 'Installateur (PI)', zone: 'combustion', params: [
    P('PI00', 'Pellet-Korrektur P1-5', '%', '0', {fixed: {orig: 9, addr: 0x36, factor: 5, offset: -45, min: -20, max: 20, status: 'ok', note: 'am Display bestätigt (0 % = roh 9, 5 % = roh 10)'}}), P('PI01', 'Saugzug-Korrektur P1-5', '%', '0', {fixed: {orig: 9, addr: 0x37, factor: 5, offset: -45, min: -20, max: 20, status: 'guess', note: 'vermutet: folgt auf PI00, Rohwert 9 = 0 %'}}), P('PI02', 'Durchfluss-Korrektur', '%', '0', {fixed: {orig: 9, addr: 0x38, factor: 5, offset: -45, min: -20, max: 20, status: 'guess', note: 'vermutet: folgt auf PI00, Rohwert 9 = 0 %'}})
  ]},
  {id: 'PC', name: 'Données canalisée (PC, Ventilator 2)', zone: 'safe', params: [
    P('PC00', 'Ventil-2 bei P1', '', '170'), P('PC01', 'Ventil-2 bei P5', '', '190'),
    P('PC02', 'Ventil-2 bei OFF', '', '180'), P('PC03', 'Ventil-2 bei Alarm', '', '220')
  ]},
  {id: 'PE', name: 'Activer composants (PE)', zone: 'combustion', params: [
    P('PE00', 'Encoder Saugzug', '', 'on', {kind: 'onoff', fixed: {orig: 1, addr: 0x29, factor: 1, offset: 0, min: 0, max: 1, status: 'guess', note: 'vermutet (ON→OFF-Test, 0x29 oder 0x2F)'}}), P('PE01', 'Durchflussmesser (Débitmètre)', '', 'on', {kind: 'onoff', fixed: {orig: 1, addr: 0x2A, factor: 1, offset: 0, min: 0, max: 1, status: 'guess', note: 'vermutet: folgt auf PE00'}}),
    P('PE02', 'Zündkerze (Bougie)', '', 'on', {kind: 'onoff', fixed: {orig: 1, addr: 0x2B, factor: 1, offset: 0, min: 0, max: 1, status: 'guess', note: 'vermutet: folgt auf PE00'}}),
    P('PE03', 'Serielle Schnittstelle', '', 'on', {kind: 'onoff', fixed: {addr: 0x2C, factor: 1, offset: 0, min: 1, max: 1, status: 'guess', note: 'vermutet'}, blocked: 'Gesperrt: „Série OFF" würde den Bus abschalten, über den dieser ESP32 mit dem Ofen spricht.'})
  ]},
  {id: 'PH', name: 'PH (Hydro, nicht im Handbuch)', zone: 'combustion', params: [
    P('PH00', 'Wassertemperatur-Grenze? (Display 80)', '', '80', {fixed: {orig: 80, addr: 0x9F, factor: 1, offset: 0, min: 75, max: 85, status: 'ok', note: 'am Display bestätigt (80 → 79)'}}),
    ...range('PH', 10).slice(1).map((c) => P(c))
  ]},
  {id: 'PP', name: 'PP (nicht im Handbuch)', zone: 'combustion', params: [
    P('PP00', 'Zeit (Display 10")', 's', '10', {fixed: {orig: 10, addr: 0x8E, factor: 1, offset: 0, min: 5, max: 15, status: 'ok', note: 'am Display bestätigt (10 → 09)'}}),
    ...range('PP', 10).slice(1).map((c) => P(c))
  ]},
  {id: 'PA', name: 'Config. ventil. (PA, Code 77)', zone: 'combustion', params: [
    P('PA00', '', '', 'on', {kind: 'onoff', fixed: {orig: 1, addr: 0x2F, factor: 1, offset: 0, min: 0, max: 1, status: 'guess', note: 'vermutet (ON→OFF-Test, 0x2F oder 0x29)'}}), P('PA01', '', '', '000'), P('PA02', '', '', '0,5'), P('PA03', '', '', '0,1'), P('PA04', '', '', '0,8')
  ]}
];

const DISPLAY_ONLY = [
  ['Zugang Technikermenü', 'P6 → mit P2 zu „RÉGLAGES TECHNICIEN" → P6 → P4 halten bis Code „A0" → P6. Blättern P2/P3, ändern P4/P5, speichern P2, zurück P1.'],
  ['Firmware-Version', 'Steht als „FIRMWARE Vxx" oben in jeder Parameterliste (PG, PF, …) am Display. Über den Micronova-Bus ist keine Versionsadresse dokumentiert – siehe „Firmware-Version suchen" unten.'],
  ['Effacer mémoires alarmes', 'Code 77 am Display. Kein dokumentierter Busbefehl.'],
  ['Test sorties (Bougie, Vis, Fumées, Vent. 1/2)', 'Schaltet Ausgänge direkt – nur am Display (laut Handbuch ab V3 nicht mehr verfügbar).'],
  ['Default', 'Code „O1" (Buchstabe O) am Display: alle Parameter auf Werkswerte, nur Zähler bleiben. Vorher EEPROM-Backup!'],
  ['Effacer heures partielles', 'Code 77 am Display.'],
  ['Déblocage', 'Code 77: hebt 60 s lang ALLE Sicherheitskontrollen auf (z.B. Abgastemperatur). Bewusst nicht fernbedienbar.'],
  ['Attivazione', 'Aktivierungsdatum (Tag-Monat-Jahr), automatisch, nur Anzeige.'],
  ['État poêle', 'P3 + P5 gleichzeitig: Etat 0 Abgastemp., 1 Schneckenzeit, 2 Saugzugdrehzahl, 3 Timer, 4 Tanktemp., 5 Durchfluss, 6 Leistung real (1-16), 7 Zulufttemp., 8 Raumsonde, 9 Druckwächter.'],
  ['Load (Chargement)', 'Im Zustand OFF P2 + P5 gleichzeitig: Schnecke läuft dauernd. Beenden nur durch Stromtrennung.'],
  ['Contrôle débit', 'Ofen kalt + OFF, PG03 (P1) bzw. PG04 (P5) anwählen → nach ~1 min 60-min-Fördertest. Abbruch mit P1.']
];
const COUNTERS = [
  ['Heures P1', 0xD0], ['Heures P2', 0xD2], ['Heures P3', 0xD4], ['Heures P4', 0xD6], ['Heures P5', 0xD8],
  ['Heures totales', 0xEA], ['Allumage', 0xEE]
];

// ============================================================
function init() {
  if (document.getElementById('tech-v1-open')) return;

  // ---------- Zustand ----------
  let current = null;            // {RAM:{}, EEPROM:{}} aus Scan
  let baseline = null;
  let source = 'Import';
  const BACKUP_KEY = 'micronova-tech-backup-v1';
  const BACKUP_VALID_MS = 30 * 24 * 3600 * 1000;   // Backup-Nachweis gilt 30 Tage (Datei liegt bei dir)
  const BACKUP_DATA_KEY = 'micronova-tech-backup-data-v1';
  let backupData = loadJSON(BACKUP_DATA_KEY, null);   // {at, source, ee:[256]}
  let backupSavedAt = (() => { const t = loadJSON(BACKUP_KEY, 0); return t && Date.now() - t < BACKUP_VALID_MS ? new Date(t) : null; })();
  let jobBusy = false;
  let scanPending = false, watchdog = null;
  let lastStove = -1;
  let writeEnabled = null;
  // Zuletzt gelesene Werte, im Browser gespeichert (bleiben nach Neuladen/Reboot)
  const STORE_KEY = 'micronova-tech-values-v1';
  const store = (() => { const s0 = loadJSON(STORE_KEY, null); return s0 && s0.EEPROM ? s0 : {RAM: {}, EEPROM: {}}; })();   // addr -> {v, at, how}
  let storeTimer = null;
  function remember(bank, addr, v, how) {
    store[bank][addr] = {v, at: Date.now(), how};
    clearTimeout(storeTimer); storeTimer = setTimeout(() => saveJSON(STORE_KEY, store), 300);
  }
  let map = loadJSON(MAP_KEY, {});
  let journal = loadJSON(JOURNAL_KEY, []);
  const openGroups = new Set(['USER']);   // aufgeklappte Gruppen bleiben beim Neuzeichnen offen

  const fmtAge = (t) => { const d = new Date(t); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString() : d.toLocaleString(); };
  const valueOf = (bank, addr) => {
    const s0 = store[bank][addr];
    return s0 ? {v: s0.v, src: `${s0.how} ${fmtAge(s0.at)}`, at: s0.at} : null;
  };
  const mappingOf = (p) => map[p.code] ? {...map[p.code], fixed: false, status: 'ok'} : p.fixed ? {...p.fixed, fixed: true} : null;
  // Originalwerte: fest hinterlegte Werte haben Vorrang vor dem Backup
  // (das Backup vom 14.12. 09:57 enthielt PG00 bereits verstellt = 296).
  const ORIG = {};
  for (const g of GROUPS) for (const p of g.params) if (p.fixed && Number.isInteger(p.fixed.orig)) ORIG[p.fixed.addr] = {v: p.fixed.orig, src: 'am Display bestätigt'};
  // Reihenfolge: am Display bestaetigt > ausdruecklich geladenes Backup > eingebautes Original (14.12.)
  let espOriginal = null;   // ORIGINAL-Backup aus HA (via ESP32), Referenz Nr. 1
  const originalOf = (addr) => (espOriginal && Number.isInteger(espOriginal[addr]) ? {v: espOriginal[addr], src: 'ORIGINAL-Backup (HA)'} : null)
    || ORIG[addr]
    || (backupData && backupData.override && Number.isInteger(backupData.ee[addr]) ? {v: backupData.ee[addr], src: 'geladenes Backup'} : null)
    || {v: ORIGINAL_EEPROM[addr], src: 'Original 14.12.'};
  const canWrite = (p, m) => m && !p.blocked && m.status === 'ok';
  const groupOf = (p) => GROUPS.find((g) => g.params.includes(p));

  // ---------- Oberflaeche ----------
  const overlay = el('div', {id: 'tech-v2-panel', style: 'display:none;position:fixed;inset:0;z-index:2147483646;background:#151515;color:#eee;overflow:auto;padding:20px;font:15px Arial;box-sizing:border-box'});
  document.body.append(overlay);

  const top = el('div', {style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap'},
    el('h2', {style: 'margin:0 12px 0 0'}, '🔧 DIADEMA IDRO – Technikermenü V8'),
    button('Schließen', () => { overlay.style.display = 'none'; }));
  overlay.append(top,
    el('p', {style: 'color:#fbbf24'},
      'Lesen: alle Register. Schreiben: nur EEPROM, nur zugeordnete Parameter, mit Backup und Rücklesen – wie am Display auch im Betrieb. ' +
      'Die Parameter-Adressen der IDRO sind in OpenXtraflame NICHT dokumentiert – jede Zuordnung muss am Originaldisplay bestätigt werden.'));

  const msg = el('div', {style: 'position:sticky;top:-20px;z-index:5;min-height:22px;padding:8px 10px;border-radius:6px;background:#242424;margin:8px 0;white-space:pre-wrap;box-shadow:0 4px 12px rgba(0,0,0,.5)', 'aria-live': 'polite'}, 'Bereit.');
  function say(text, kind) {
    msg.textContent = text;
    msg.style.background = kind === 'ok' ? '#14532d' : kind === 'err' ? '#7f1d1d' : kind === 'warn' ? '#713f12' : '#242424';
  }
  overlay.append(msg);

  // ----- A0 / Live-Diagnose (unveraendert aus V7) -----
  const loginBox = el('div', {style: BOX},
    el('strong', null, 'A0 – Originaldisplay / UART'),
    el('p', null, 'Fernanmeldung nicht verfügbar: kein verifizierter UART-Tastenbefehl. Technikermenü am Display: RÉGLAGES TECHNICIEN, Code A0 (Handbuch 00227596).'));
  const liveBox = el('div', {style: 'border-top:1px solid #3a3a3a;margin-top:12px;padding-top:12px'});
  const liveText = el('p', null, 'Warte auf Messwert …');
  const readings = el('div');
  const history = el('p', {style: 'font:13px monospace;white-space:pre-wrap'});
  liveBox.append(el('strong', null, 'UART Live-Diagnose – fünf RAM-Kandidaten'), liveText, readings, history);
  loginBox.append(liveBox);
  overlay.append(loginBox);

  const diagRows = {}, diagCache = {};
  for (const r of ['1D', '1A', '2E', '45', 'C5']) { diagRows[r] = el('p', null, 'RAM 0x' + r + ': —'); readings.append(diagRows[r]); }
  let diagBusy = false, diagLast = '', diagEvents = [];
  async function pollTech() {
    if (overlay.style.display === 'none' || diagBusy) return;
    diagBusy = true;
    try {
      const r = await fetch('/text_sensor/' + enc(ESP.diag), {cache: 'no-store', signal: AbortSignal.timeout(4000)});
      if (!r.ok) throw Error('HTTP ' + r.status);
      const d = await r.json();
      const parts = String(d.value ?? d.state ?? '').trim().toUpperCase().split(';');
      if (!['RUN', 'PAUSE'].includes(parts[0])) throw Error('Diagnoseformat nicht verfügbar');
      for (const part of parts.slice(1)) {
        const m = part.match(/^([0-9A-F]{2})=([0-9A-F]{2}|--),(\d+)$/);
        if (!m || !diagRows[m[1]]) continue;
        if (m[2] !== '--') diagCache[m[1]] = {v: m[2], age: Number(m[3]), at: Date.now()};
      }
      const ageOf = (c) => c ? c.age + Math.floor((Date.now() - c.at) / 1000) : Infinity;
      for (const [key, row] of Object.entries(diagRows)) {
        const c = diagCache[key], age = ageOf(c);
        row.textContent = 'RAM 0x' + key + ': ' + (c ? '0x' + c.v + ' (' + parseInt(c.v, 16) + ') | Alter ca. ' + age + ' s' + (age > 90 ? ' | veraltet' : '') : 'Noch kein gültiger Wert');
        row.style.color = !c || age > 90 ? '#fbbf24' : '#ddd';
      }
      const c = diagCache['1A'], v = c?.v, age = ageOf(c);
      const names = {'00': 'Normalanzeige', '28': 'Menüauswahl (Kandidat)', '29': 'Menüauswahl (Kandidat)', '2E': 'Codeeingabe (Kandidat)', '31': 'Technikerbereich (Kandidat)'};
      const desc = parts[0] === 'PAUSE' ? 'Scanner/Technikerauftrag aktiv – pausiert' : age > 90 ? 'Kein aktueller Status' : (names[v] || 'Menü-ID nicht zugeordnet: ' + v);
      liveText.textContent = desc; liveText.style.color = '#fbbf24';
      if (parts[0] === 'RUN' && age <= 90 && v !== diagLast) {
        diagLast = v;
        diagEvents.unshift(new Date().toLocaleTimeString() + '  ' + v + '  ' + desc);
        diagEvents = diagEvents.slice(0, 20);
        history.textContent = diagEvents.join('\n');
      }
    } catch (e) {
      liveText.textContent = 'Live-Abfrage nicht verfügbar: ' + e.message + ' | Letzte Werte, nicht live.';
      liveText.style.color = '#fbbf24';
    } finally { diagBusy = false; }
  }
  setInterval(pollTech, 2500);

  // ============================================================
  // ESP32-Auftraege (techniker.yaml)
  // ============================================================
  async function post(path) {
    const r = await fetch(path, {method: 'POST', signal: AbortSignal.timeout(10000)});
    if (!r.ok) throw Error('HTTP ' + r.status + ' bei ' + decodeURIComponent(path));
  }
  async function getState(kind, name) {
    const r = await fetch('/' + kind + '/' + enc(name), {cache: 'no-store', signal: AbortSignal.timeout(4000)});
    if (!r.ok) throw Error('HTTP ' + r.status);
    return r.json();
  }
  function parseResult(text) {
    const f = String(text || '').split(';');
    if (f.length < 10) return null;
    const num = (s) => { const n = parseInt(s, 10); return Number.isFinite(n) ? n : -1; };
    return {nonce: f[0], status: f[1], op: f[2], bank: f[3], addr: parseInt(f[4], 16),
            old: num(f[5]), value: num(f[6]), rb: num(f[7]), stove: num(f[8]), message: f.slice(9).join(';')};
  }

  // Fuehrt einen Auftrag aus und wartet auf das Ergebnis mit derselben Nonce.
  async function espJob(cmd) {
    if (jobBusy) throw Error('Es läuft bereits ein Auftrag');
    jobBusy = true; updateLocks();
    try {
      for (let attempt = 1; ; attempt++) {
        const r = await espJobOnce(cmd);
        if (r.status !== 'BUSY' || attempt >= 4 || /Registerscan/.test(r.message)) return r;
        say(`ESP32 beschäftigt (${r.message}) – neuer Versuch ${attempt}/3 …`, 'warn');
        await sleep(2500);
      }
    } finally {
      jobBusy = false; updateLocks();
    }
  }

  async function espJobOnce(cmd) {
    {
      const nonce = Math.random().toString(36).slice(2, 10);
      await post('/text/' + enc(ESP.command) + '/set?value=' + enc(cmd + ';' + nonce));
      await post('/button/' + enc(ESP.execute) + '/press');
      const deadline = Date.now() + 45000;   // inkl. Warten auf Uhrlesung/Bus
      while (Date.now() < deadline) {
        await sleep(500);
        let d;
        try { d = await getState('text_sensor', ESP.result); } catch (_) { continue; }
        const r = parseResult(d.value ?? d.state);
        if (!r || r.nonce !== nonce || r.status === 'LAEUFT') continue;
        if (r.stove >= 0) { lastStove = r.stove; }
        const bank = r.bank === 'EE' ? 'EEPROM' : 'RAM';
        if (r.status === 'OK' && r.rb >= 0) remember(bank, r.addr, r.rb, r.op === 'W' ? 'geschrieben' : 'gelesen');
        else if (r.old >= 0) remember(bank, r.addr, r.old, 'gelesen');
        if (r.stove >= 0) remember('RAM', 0x21, r.stove, 'gelesen');
        updateStatusBox();
        return r;
      }
      throw Error('Keine Antwort vom ESP32 innerhalb von 45 s (Ergebnis im Debug-Log prüfen)');
    }
  }

  // ---------- EEPROM-Abbild im Flash des ESP32 (nach Neustart wieder da) ----------
  const ESP_SEQ_KEY = 'micronova-tech-espseq-v1';
  let espSnap = {seq: -1, count: 0};
  async function loadEspSnapshot(force) {
    const parts = ['00-3F', '40-7F', '80-BF', 'C0-FF'];
    let seq = -1, count = 0;
    const vals = new Array(256);
    for (let k = 0; k < 4; k++) {
      let d; try { d = await getState('text_sensor', 'Tech EE ' + parts[k]); } catch (_) { return false; }
      const m = String(d.value ?? d.state ?? '').match(/^(\d+);([0-9A-F-]{128})$/i);
      if (!m) return false;
      seq = Number(m[1]);
      for (let i = 0; i < 64; i++) {
        const h = m[2].substr(i * 2, 2);
        if (h !== '--') { vals[k * 64 + i] = parseInt(h, 16); count++; }
      }
    }
    espSnap = {seq, count};
    // ORIGINAL-Backup (Spiegel der HA-Datei)
    try {
      const ov = new Array(256); let oc = 0;
      for (let k = 0; k < 4; k++) {
        const d = await getState('text_sensor', 'Tech OR ' + parts[k]);
        const m2 = String(d.value ?? d.state ?? '').match(/^(\d+);([0-9A-F-]{128})$/i);
        if (!m2) throw 0;
        for (let i = 0; i < 64; i++) { const h = m2[2].substr(i * 2, 2); if (h !== '--') { ov[k * 64 + i] = parseInt(h, 16); oc++; } }
      }
      espOriginal = oc === 256 ? ov : null;
    } catch (_) { /* aeltere techniker.yaml */ }
    const known = Number(loadJSON(ESP_SEQ_KEY, -1));
    if (force || seq !== known || !Object.keys(store.EEPROM).length) {
      vals.forEach((v, a) => { if (v !== undefined && (!store.EEPROM[a] || store.EEPROM[a].how !== 'gelesen' || seq !== known)) remember('EEPROM', a, v, 'ESP-Speicher'); });
      saveJSON(ESP_SEQ_KEY, seq);
    }
    renderAll();
    return true;
  }

  async function refreshWriteEnable() {
    try {
      const d = await getState('switch', ESP.enable);
      writeEnabled = d.value === true || d.state === 'ON';
    } catch (_) { writeEnabled = null; }
    updateStatusBox();
    return writeEnabled;
  }

  // ----- Status / Freigabe -----
  const AUTO_DL_KEY = 'micronova-tech-autodl-v1';
  const autoDl = el('input', {type: 'checkbox', checked: loadJSON(AUTO_DL_KEY, true) !== false, onchange: () => saveJSON(AUTO_DL_KEY, autoDl.checked)});
  const autoDlLabel = el('label', {style: 'display:block;margin-top:4px'}, autoDl, ' Nach jedem Scan Backup-Datei automatisch auf diesen Rechner herunterladen');
  const statusBox = el('div', {style: BOX});
  const stStove = el('div'), stEnable = el('div'), stBackup = el('div'), stEsp = el('div'), stOrig = el('div');
  const enableBtn = button('Schreibfreigabe EIN (10 min)', async () => {
    try { await post('/switch/' + enc(ESP.enable) + '/' + (writeEnabled ? 'turn_off' : 'turn_on')); } catch (e) { say('Schalter nicht erreichbar: ' + e.message, 'err'); }
    await refreshWriteEnable();
  });
  const readStoveBtn = button('Ofenstatus lesen', async () => {
    try { const r = await espJob('R;RAM;21'); say('Ofenstatus: ' + stoveStateText(r.stove), r.status === 'OK' ? 'ok' : 'err'); }
    catch (e) { say(e.message, 'err'); }
  });
  statusBox.append(el('strong', null, 'Status & Schreibvoraussetzungen'), stStove, stEnable, stBackup, stEsp, stOrig, autoDlLabel,
    el('div', null, enableBtn, readStoveBtn));
  overlay.append(statusBox);
  function updateStatusBox() {
    stOrig.textContent = espOriginal ? 'ORIGINAL-Backup (HA, schreibgeschützt): vorhanden ✓' : 'ORIGINAL-Backup (HA): noch nicht erstellt – unten „ORIGINAL-Backup erstellen"';
    stOrig.style.color = espOriginal ? '#86efac' : '#fbbf24';
    stEsp.textContent = espSnap.seq >= 0 ? `Backup im ESP32 (Flash, bleibt nach Neustart): ${espSnap.count}/256 Werte · Stand Nr. ${espSnap.seq} ✓` : 'Backup im ESP32: noch nicht geladen (neue techniker.yaml geflasht?)';
    stEsp.style.color = espSnap.count === 256 ? '#86efac' : '#fbbf24';
    stStove.textContent = 'Ofenstatus (RAM 0x21, zuletzt gelesen): ' + stoveStateText(lastStove) + (lastStove > 0 ? '  ⚠ in Betrieb – Änderungen wirken sofort' : '');
    stStove.style.color = lastStove > 0 ? '#fbbf24' : '#ddd';
    stEnable.textContent = 'Schreibfreigabe (ESP32-Schalter): ' + (writeEnabled === null ? 'unbekannt' : writeEnabled ? 'EIN ✓' : 'AUS');
    stEnable.style.color = writeEnabled ? '#86efac' : '#fbbf24';
    enableBtn.textContent = writeEnabled ? 'Schreibfreigabe AUS' : 'Schreibfreigabe EIN (10 min)';
    stBackup.textContent = 'Backup-Datei auf diesem Rechner: ' + (!backupSavedAt && espSnap.count === 256 ? 'noch keine – Backup im ESP32 reicht zum Schreiben ✓' : backupSavedAt ? 'gespeichert ' + backupSavedAt.toLocaleString() + ' ✓' : 'fehlt – Scan (geht auch im Betrieb) + „EEPROM-Backup TXT"');
    stBackup.style.color = backupSavedAt || espSnap.count === 256 ? '#86efac' : '#fbbf24';
  }

  // ----- Einzelregister / Bereich lesen -----
  const INP = 'width:90px;padding:7px;background:#151515;color:#fff;border:1px solid #555;border-radius:5px';
  const directBox = el('div', {style: BOX});
  const dBank = el('select', {style: 'padding:7px;background:#151515;color:#fff;border:1px solid #555;border-radius:5px'},
    el('option', {value: 'EE'}, 'EEPROM 0x20'), el('option', {value: 'RAM'}, 'RAM 0x00'));
  const dAddr = el('input', {placeholder: 'von hex, z.B. 8D', maxLength: 2, style: INP + ';margin:0 6px'});
  const dAddr2 = el('input', {placeholder: 'bis (optional)', maxLength: 2, style: INP + ';margin:0 6px'});
  const dOut = el('div', {style: 'font-family:monospace;margin-top:8px;white-space:pre-line;color:#ddd'});
  const dBtn = button('Live lesen', async () => {
    const a = parseInt(dAddr.value.trim().replace(/^0x/i, ''), 16);
    if (!Number.isInteger(a) || a < 0 || a > 255) { say('Von-Adresse 00..FF (hex) eingeben.', 'err'); return; }
    let b = a;
    if (dAddr2.value.trim() !== '') {
      b = parseInt(dAddr2.value.trim().replace(/^0x/i, ''), 16);
      if (!Number.isInteger(b) || b < 0 || b > 255) { say('Bis-Adresse 00..FF (hex) eingeben.', 'err'); return; }
    }
    const lo = Math.min(a, b), hi = Math.max(a, b);
    if (hi - lo + 1 > 32) { say('Höchstens 32 Register am Stück – für mehr den Registerscan nutzen.', 'err'); return; }
    const bank = dBank.value === 'EE' ? 'EEPROM' : 'RAM';
    try {
      dOut.textContent = 'lese …';
      const lines = [];
      for (let i = lo; i <= hi; i++) {
        const r = await espJob(`R;${dBank.value};${hex(i)}`);
        if (r.status !== 'OK') { lines.push(`${bank} 0x${hex(i)} = ${r.status}: ${r.message}`); dOut.textContent = lines.join('\n'); continue; }
        const k = KNOWN[bank][i];
        lines.push(`${bank} 0x${hex(i)} = 0x${hex(r.old)} (${r.old})` + (k ? ` → ${k[0]}: ${k[2](r.old)}` : ''));
        dOut.textContent = lines.join('\n');
      }
      renderAll();
    } catch (e) { dOut.textContent = ''; say(e.message, 'err'); }
  });
  directBox.append(el('strong', null, 'Einzelregister / Bereich live lesen (pausiert die Ofenabfrage)'), el('br'),
    el('span', {style: 'font-size:12px;color:#888'}, 'Nur „von" = ein Register · „von" + „bis" = Bereich (max. 32)'), el('br'),
    dBank, dAddr, dAddr2, dBtn, dOut);
  overlay.append(directBox);

  // ============================================================
  // Parameter lesen / schreiben / zuordnen
  // ============================================================
  const paramBox = el('div', {style: 'margin:16px 0'});
  const valInfo = el('span', {style: 'font-size:13px;color:#bbb;margin-left:10px'});
  const paramHead = el('div', {style: 'display:flex;align-items:center;flex-wrap:wrap;gap:6px'}, el('h3', {style: 'margin:12px 0'}, 'Menüparameter'), valInfo);
  overlay.append(paramHead, paramBox);

  // Anzeige = Rohwert × Faktor + Offset (z.B. 0,1 s oder 10 U/min pro Schritt)
  const fmtNum = (x) => String(Math.round(x * 1000) / 1000).replace('.', ',');
  const toDisp = (raw, m) => raw * (m.factor ?? 1) + (m.offset ?? 0);
  function toRaw(d, m) {
    const raw = Math.round((d - (m.offset ?? 0)) / (m.factor ?? 1));
    return Math.abs(toDisp(raw, m) - d) < 1e-6 ? raw : NaN;
  }
  // Anzeige wie am Display: ON/OFF bzw. Wert + Einheit
  function valText(p, m, raw) {
    if (raw === undefined || raw === null || raw < 0) return '—';
    if (p.kind === 'onoff') return raw === 1 ? 'ON' : raw === 0 ? 'OFF' : `? (${raw})`;
    return fmtNum(toDisp(raw, m)) + (p.unit ? ' ' + p.unit : '');
  }
  const parseNum = (t) => Number(String(t).trim().replace(',', '.'));
  const zoneOf = (p) => p.zone || groupOf(p)?.zone || 'combustion';

  async function readParam(p) {
    const m = mappingOf(p);
    if (!m) return;
    try {
      const r = await espJob(`R;EE;${hex(m.addr)}`);
      say(r.status === 'OK' ? `${p.code} = ${valText(p, m, r.old)} (EEPROM 0x${hex(m.addr)}, roh ${r.old})` : `${r.status}: ${r.message}`, r.status === 'OK' ? 'ok' : 'err');
      renderAll();
    } catch (e) { say(e.message, 'err'); }
  }

  // Gemeinsamer, abgesicherter Schreibablauf (auch fuer "Rueckgaengig").
  // min/max in Anzeigeeinheiten; fixedRaw/expectOld als Rohwerte.
  async function guardedWrite({code, label, addr, min, max, factor = 1, offset = 0, unit = '', zone, fixedRaw, expectOld, kind}) {
    const m = {factor, offset};
    if (scanPending) { say('Während eines Scans wird nicht geschrieben.', 'err'); return null; }
    if (!backupSavedAt && espSnap.count === 256) { backupSavedAt = new Date(); }
    if (!backupSavedAt) { say('Schreiben gesperrt: einmalig ein EEPROM-Backup speichern – unten bei „Registerscan": „Register aktualisieren" (1 min) und dann „EEPROM-Backup TXT". Gilt danach 30 Tage.', 'err'); return null; }
    if (await refreshWriteEnable() !== true) {
      if (!confirm('„Techniker Schreibfreigabe" ist AUS.\nJetzt für 10 Minuten einschalten?')) { say('Schreiben abgebrochen: Schreibfreigabe ist AUS.', 'err'); return null; }
      try { await post('/switch/' + enc(ESP.enable) + '/turn_on'); } catch (e) { say('Schreibfreigabe nicht schaltbar: ' + e.message, 'err'); return null; }
      if (await refreshWriteEnable() !== true) { say('Schreibfreigabe ließ sich nicht einschalten.', 'err'); return null; }
    }

    say(`Lese aktuellen Wert von EEPROM 0x${hex(addr)} …`);
    const r = await espJob(`R;EE;${hex(addr)}`);
    if (r.status !== 'OK') { say(`Lesen fehlgeschlagen: ${r.status} – ${r.message}`, 'err'); return null; }
    const running = r.stove !== 0;
    const cur = r.old;
    renderAll();

    if (expectOld !== undefined && cur !== expectOld) {
      say(`Abgebrochen: aktueller Wert ${cur} weicht vom angezeigten ${expectOld} ab – bitte „Register aktualisieren" und erneut versuchen.`, 'err');
      return null;
    }

    let nv = fixedRaw;
    if (nv === undefined) {
      const og = originalOf(addr);
      const input = prompt(`${code} – ${label}\nEEPROM 0x${hex(addr)}\nAktuell: ${fmtNum(toDisp(cur, m))} ${unit} (roh ${cur} / 0x${hex(cur)})\n` +
        (og ? `Original: ${fmtNum(toDisp(og.v, m))} ${unit} (${og.src})\n` : '') + `Erlaubt: ${fmtNum(min)} … ${fmtNum(max)} ${unit}` +
        (factor !== 1 ? `, Schrittweite ${fmtNum(factor)}` : '') + '\n\nNeuer Wert:', fmtNum(toDisp(cur, m)));
      if (input === null) { say('Abgebrochen.'); return null; }
      const t = input.trim().toUpperCase();
      const d = kind === 'onoff' ? (t === 'ON' || t === '1' ? 1 : t === 'OFF' || t === '0' ? 0 : NaN) : parseNum(input);
      if (!Number.isFinite(d) || d < min - 1e-9 || d > max + 1e-9) { say(`Ungültiger Wert. Erlaubt: ${fmtNum(min)} … ${fmtNum(max)} ${unit}.`, 'err'); return null; }
      nv = toRaw(d, m);
      if (!Number.isInteger(nv)) { say(`Wert passt nicht zur Schrittweite ${fmtNum(factor)}.`, 'err'); return null; }
    }
    if (!Number.isInteger(nv) || nv < 0 || nv > 255) { say('Rohwert außerhalb 0…255 – nicht schreibbar.', 'err'); return null; }
    if (nv === cur) { say(`${code}: Wert ist bereits gesetzt – nichts zu schreiben.`, 'ok'); return null; }

    if (zone === 'combustion') {
      const typed = prompt(`⚠ ${code} ist ein Werks-/Verbrennungsparameter.\nFalsche Werte können Verbrennung, Abgas- und Wassersicherheit beeinträchtigen.\n\nZur Bestätigung „${code}" eintippen:`);
      if ((typed || '').trim().toUpperCase() !== code.toUpperCase()) { say('Abgebrochen (Bestätigung stimmt nicht).'); return null; }
    }
    if (!confirm(`${code} – ${label}\nEEPROM 0x${hex(addr)}: ${fmtNum(toDisp(cur, m))} → ${fmtNum(toDisp(nv, m))} ${unit}\n(roh ${cur} → ${nv})\n` +
      (running ? `\n⚠ Ofen läuft (${stoveStateText(r.stove)}) – die Änderung wirkt sofort, wie am Display.\n` : '') +
      `\nJetzt schreiben? Der ESP32 liest den Wert danach zurück.`)) { say('Abgebrochen.'); return null; }

    say(`Schreibe EEPROM 0x${hex(addr)}: roh ${cur} → ${nv} …`, 'warn');
    const w = await espJob(`W;EE;${hex(addr)};${hex(nv)};${hex(cur)}`);
    const entry = {t: Date.now(), code, label, addr, old: cur, value: nv, rb: w.rb, status: w.status, message: w.message};
    journal.unshift(entry); journal = journal.slice(0, 100); saveJSON(JOURNAL_KEY, journal);
    if (current && current.EEPROM && w.rb >= 0) current.EEPROM[addr] = w.rb;
    say(`${w.status}: ${code} EEPROM 0x${hex(addr)} roh ${cur} → ${nv}, zurückgelesen ${w.rb < 0 ? '—' : w.rb}. ${w.message}`,
        w.status === 'OK' ? 'ok' : 'err');
    renderAll();
    return w;
  }

  async function restoreOriginal(addr, orig, cur, code) {
    try {
      await guardedWrite({code: code || 'EE' + hex(addr), label: 'Originalwert', addr, min: 0, max: 255, zone: 'safe', fixedRaw: orig, expectOld: cur});
    } catch (e) { say(e.message, 'err'); }
  }

  function confirmGuess(p, m) {
    const v = valueOf('EEPROM', m.addr);
    const shown = v ? valText(p, m, v.v) : '(erst lesen)';
    if (!confirm(`${p.code} ist nur vermutet: EEPROM 0x${hex(m.addr)}.\nAktuell gelesen: ${shown}\n\nZeigt das Display bei ${p.code} genau diesen Wert? Nur dann OK – danach ist Schreiben möglich.`)) return;
    map[p.code] = {addr: m.addr, factor: m.factor, offset: m.offset, min: m.min, max: m.max, at: new Date().toISOString(), confirmed: true};
    saveJSON(MAP_KEY, map); say(`${p.code} bestätigt.`, 'ok'); renderAll();
  }

  async function writeParam(p) {
    if (p.blocked) { say(p.blocked, 'err'); return; }
    const m = mappingOf(p);
    if (m && m.status !== 'ok') { say(`${p.code} ist nur vermutet – erst „Bestätigen".`, 'err'); return; }
    if (!m) { say(`${p.code} ist keiner Adresse zugeordnet.`, 'err'); return; }
    if (!Number.isFinite(m.min) || !Number.isFinite(m.max)) { say(`${p.code}: Min/Max fehlen in der Zuordnung.`, 'err'); return; }
    try {
      await guardedWrite({code: p.code, label: p.name, addr: m.addr, min: m.min, max: m.max,
        factor: m.factor ?? 1, offset: m.offset ?? 0, unit: p.kind === 'onoff' ? '(ON/OFF)' : p.unit, zone: zoneOf(p), kind: p.kind});
    } catch (e) { say(e.message, 'err'); }
  }

  function assignParam(p, presetAddr) {
    const old = map[p.code] || (p.fixed && p.fixed.status === 'guess' ? p.fixed : null);
    const a = prompt(`${p.code}${p.name !== p.code ? ' – ' + p.name : ''}\nEEPROM-Adresse (hex, 00..FF).\nNur eintragen, wenn am Originaldisplay bestätigt (Zuordnungs-Assistent unten).`,
      presetAddr !== undefined ? hex(presetAddr) : old ? hex(old.addr) : '');
    if (a === null) return;
    const addr = parseInt(a.trim().replace(/^0x/i, ''), 16);
    if (!Number.isInteger(addr) || addr < 0 || addr > 255) { say('Ungültige Adresse.', 'err'); return; }
    if (addr >= 0xF8 && addr <= 0xFD) { say('F8..FD ist die Ofenuhr – dafür gibt es „TAG UND UHRZEIT SPEICHERN".', 'err'); return; }
    const fo = prompt(`${p.code}: Umrechnung „Faktor;Offset" (Anzeige = Rohwert × Faktor + Offset)\n` +
      `Beispiele: 1;0 (direkt) · 0,1;0 (Zehntelsekunden) · 10;0 (U/min in 10er-Schritten) · 10;240 (Lüfter wie Fan RPM)\n` +
      `Ermitteln: Displaywert ÷ Rohwert aus dem Scan.` + (p.example ? `\nHandbuch-Beispielwert: ${p.example} ${p.unit}` : ''),
      old ? `${fmtNum(old.factor ?? 1)};${fmtNum(old.offset ?? 0)}` : '1;0');
    if (fo === null) return;
    const [fs, os] = fo.split(';');
    const factor = parseNum(fs), offset = parseNum(os ?? '0');
    if (!Number.isFinite(factor) || factor === 0 || !Number.isFinite(offset)) { say('Faktor;Offset ungültig.', 'err'); return; }
    const mm = prompt(`${p.code}: erlaubter Bereich in Anzeigeeinheiten „min-max" (laut Handbuch/Display)`, old ? `${fmtNum(old.min)}-${fmtNum(old.max)}` : '');
    if (mm === null) return;
    const mt = mm.trim().match(/^(-?[\d.,]+)\s*-\s*(-?[\d.,]+)$/);
    const min = mt ? parseNum(mt[1]) : NaN, max = mt ? parseNum(mt[2]) : NaN;
    const mtest = {factor, offset};
    if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) { say('Bereich im Format z.B. 0-20 oder 0,6-3,0 eingeben.', 'err'); return; }
    const rmin = toRaw(min, mtest), rmax = toRaw(max, mtest);
    if (!(Math.min(rmin, rmax) >= 0 && Math.max(rmin, rmax) <= 255)) { say(`Bereich ergibt Rohwerte ${rmin}…${rmax} – muss in 0…255 liegen und zur Schrittweite passen.`, 'err'); return; }
    const other = Object.entries(map).find(([c, v]) => c !== p.code && v.addr === addr);
    if (other && !confirm(`Adresse 0x${hex(addr)} ist bereits ${other[0]} zugeordnet. Trotzdem zuordnen?`)) return;
    map[p.code] = {addr, factor, offset, min, max, at: new Date().toISOString()};
    saveJSON(MAP_KEY, map);
    say(`${p.code} → EEPROM 0x${hex(addr)} (Anzeige = roh × ${fmtNum(factor)} + ${fmtNum(offset)}, ${fmtNum(min)}…${fmtNum(max)} ${p.unit}) gespeichert.`, 'ok');
    renderAll();
  }

  function unassignParam(p) {
    if (!confirm(`Zuordnung von ${p.code} entfernen?`)) return;
    delete map[p.code]; saveJSON(MAP_KEY, map); renderAll();
  }

  function renderParams() {
    paramBox.replaceChildren();
    const ts = Object.values(store.EEPROM).map((x) => x.at);
    valInfo.textContent = ts.length ? `Werte gespeichert · ältester ${fmtAge(Math.min(...ts))} · neuester ${fmtAge(Math.max(...ts))}` : 'Noch keine Werte gespeichert – „Werte aktualisieren" klicken.';
    const grid = el('div', {style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:10px'});
    for (const g of GROUPS) {
      const mapped = g.params.filter((p) => mappingOf(p)).length;
      const d = el('details', {style: BOX + ';margin:0', open: openGroups.has(g.id)});
      d.addEventListener('toggle', () => { if (d.open) openGroups.add(g.id); else openGroups.delete(g.id); });
      d.append(el('summary', {style: 'cursor:pointer'}, `${g.name}  (${mapped}/${g.params.length} zugeordnet)` + (g.zone === 'combustion' ? '  ⚠' : '')));
      if (g.zone === 'combustion') d.append(el('p', {style: 'color:#fbbf24;font-size:13px'}, 'Werks-/Verbrennungsparameter: Schreiben nur mit eingetipptem Code.'));
      for (const p of g.params) {
        const m = mappingOf(p);
        const val = m ? valueOf('EEPROM', m.addr) : null;
        const row = el('div', {style: 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px;border-bottom:1px solid #3a3a3a;padding:6px 0'});
        const o = m ? originalOf(m.addr) : null;
        const changed = !!(val && o && val.v !== o.v);
        const left = el('div', {style: 'min-width:150px;flex:1'},
          el('strong', null, p.code), p.name !== p.code ? ' – ' + p.name : '',
          el('div', {style: 'font-size:11px;color:#999'},
            m ? `EEPROM 0x${hex(m.addr)}` + (m.status === 'ok' ? ' · ✅ bestätigt' : ' · Adresse noch nicht am Display geprüft') : 'noch keiner Adresse zugeordnet',
            p.blocked ? el('div', {style: 'color:#fca5a5'}, p.blocked) : ''));
        const badge = !m ? '' : !val ? el('div', {style: 'font-size:12px;color:#999'}, 'noch nicht gelesen')
          : !o ? el('div', {style: 'font-size:12px;color:#999'}, 'kein Original bekannt')
          : changed ? el('div', {style: 'font-size:12px;color:#fbbf24;font-weight:700'}, `✎ VERÄNDERT · Original ${valText(p, m, o.v)}`)
          : el('div', {style: 'font-size:12px;color:#86efac;font-weight:700'}, '✓ ORIGINAL');
        const mid = el('div', {style: 'min-width:130px;text-align:right'},
          el('div', {style: 'font-size:18px;font-weight:800;font-family:monospace;color:' + (changed ? '#fbbf24' : '#fff')}, m ? valText(p, m, val?.v) : '—'),
          badge,
          val ? el('div', {style: 'font-size:10px;color:#777'}, `roh ${val.v} · ${val.src}`) : '');
        const right = el('div');
        if (m) {
          right.append(button('Lesen', () => readParam(p), BTN_SMALL));
          if (changed && !p.blocked) right.append(button('Original', () => restoreOriginal(m.addr, o.v, val.v, p.code), BTN_SMALL + ';border-color:#86efac'));
          if (canWrite(p, m)) right.append(button('Schreiben', () => writeParam(p), BTN_SMALL + ';border-color:#f59e0b'));
          else if (m.status === 'guess' && !p.blocked) right.append(button('Bestätigen', () => confirmGuess(p, m), BTN_SMALL));
          if (!m.fixed) right.append(button('×', () => unassignParam(p), BTN_SMALL));
        } else {
          right.append(button('Zuordnen', () => assignParam(p), BTN_SMALL));
        }
        row.append(left, mid, right);
        d.append(row);
      }
      grid.append(d);
    }

    // Zaehler (nur lesen)
    const c = el('details', {style: BOX + ';margin:0', open: openGroups.has('CNT')});
    c.addEventListener('toggle', () => { if (c.open) openGroups.add('CNT'); else openGroups.delete('CNT'); });
    c.append(el('summary', {style: 'cursor:pointer'}, 'Mémoires compteurs (nur lesen)'),
      el('p', {style: 'font-size:13px;color:#fbbf24'}, 'Adressen aus OpenXtraflame (Black-Label-Tabelle, MSB×256+LSB). An der IDRO nicht geprüft – mit dem Display vergleichen.'));
    for (const [name, lsb] of COUNTERS) {
      const lo = valueOf('EEPROM', lsb), hi = valueOf('EEPROM', lsb + 1);
      c.append(el('div', {style: 'display:flex;justify-content:space-between;border-bottom:1px solid #3a3a3a;padding:6px 0'},
        el('span', null, `${name}  (0x${hex(lsb + 1)}/0x${hex(lsb)})`),
        el('span', {style: 'font-family:monospace'}, lo && hi ? String(hi.v * 256 + lo.v) : '— (Scan laden)')));
    }
    grid.append(c);

    // Display-Funktionen
    const f = el('details', {style: BOX + ';margin:0', open: openGroups.has('DISP')});
    f.addEventListener('toggle', () => { if (f.open) openGroups.add('DISP'); else openGroups.delete('DISP'); });
    f.append(el('summary', {style: 'cursor:pointer'}, 'Funktionen nur am Originaldisplay'));
    for (const [n, t] of DISPLAY_ONLY) f.append(el('div', {style: 'border-bottom:1px solid #3a3a3a;padding:6px 0'}, el('strong', null, n), el('div', {style: 'font-size:13px;color:#bbb'}, t)));
    grid.append(f);

    // Live-Dekodierung
    const s = el('details', {style: BOX + ';margin:0', open: openGroups.has('STAT')});
    s.addEventListener('toggle', () => { if (s.open) openGroups.add('STAT'); else openGroups.delete('STAT'); });
    const v21 = valueOf('RAM', 0x21), v33 = valueOf('RAM', 0x33), v34 = valueOf('RAM', 0x34);
    s.append(el('summary', {style: 'cursor:pointer'}, 'Status & Alarm (Scan/Live)'),
      el('div', null, 'Ofenstatus RAM 0x21: ' + (v21 ? stoveStateText(v21.v) : '—')),
      el('div', null, 'Alarmcode RAM 0x33 (OX-Kandidat): ' + (v33 ? `0x${hex(v33.v)} – ${ALARMS_IDRO[v33.v] || 'unbekannt'}` : '—')),
      el('div', null, 'Leistung real RAM 0x34 (OX-Kandidat): ' + (v34 ? `${v34.v} → P${Math.floor(v34.v / 4) + 1}` : '—')),
      el('div', {style: 'margin-top:6px'},
        button('0x33 live lesen', async () => { try { await espJob('R;RAM;33'); renderAll(); } catch (e) { say(e.message, 'err'); } }, BTN_SMALL),
        button('0x34 live lesen', async () => { try { await espJob('R;RAM;34'); renderAll(); } catch (e) { say(e.message, 'err'); } }, BTN_SMALL)));
    grid.append(s);

    paramBox.append(grid);
  }

  // ============================================================
  // Zuordnungs-Assistent + Journal
  // ============================================================
  const assistBox = el('div', {style: BOX});
  overlay.append(assistBox);
  function renderAssistant() {
    assistBox.replaceChildren(el('strong', null, 'Zuordnungs-Assistent (Parameter am Display finden)'),
      el('ol', {style: 'margin:6px 0 10px 18px;padding:0;font-size:14px'},
        el('li', null, '„Register aktualisieren" (geht auch im Betrieb) → danach „Als Vergleich merken".'),
        el('li', null, 'Am Originaldisplay (Code A0) GENAU EINEN Parameter um einen bekannten Betrag ändern und speichern.'),
        el('li', null, 'Erneut „Register aktualisieren". Die geänderte EEPROM-Adresse erscheint unten → dem Parameter zuordnen.'),
        el('li', null, 'Am Display auf den alten Wert zurückstellen (oder hier per Schreiben – dann ist die Zuordnung zugleich getestet).')));
    if (!current || !baseline) { assistBox.append(el('div', {style: 'color:#bbb'}, 'Vergleich: ' + (baseline ? 'gemerkt' : 'noch keiner') + ' | aktueller Scan: ' + (current ? 'geladen' : 'keiner'))); return; }
    const diffs = [];
    for (let i = 0; i < 256; i++) {
      const a = baseline.EEPROM[i], b = current.EEPROM[i];
      if (a !== undefined && b !== undefined && a !== b) diffs.push([i, a, b]);
    }
    if (!diffs.length) { assistBox.append(el('div', {style: 'color:#bbb'}, 'Keine EEPROM-Änderung gegenüber dem Vergleich.')); return; }
    if (diffs.length > 3) assistBox.append(el('div', {style: 'color:#fbbf24'}, `${diffs.length} Adressen geändert – für eine sichere Zuordnung nur EINEN Parameter pro Durchgang ändern (Uhr F8–FA ändert sich von selbst).`));
    const all = GROUPS.flatMap((g) => g.params).filter((p) => !(p.fixed && p.fixed.status === 'ok') && !p.blocked);
    for (const [addr, a, b] of diffs) {
      const sel = el('select', {style: 'padding:5px;background:#151515;color:#fff;border:1px solid #555;border-radius:5px'},
        el('option', {value: ''}, 'Parameter wählen …'), ...all.map((p) => el('option', {value: p.code}, p.code + (map[p.code] ? ` (jetzt 0x${hex(map[p.code].addr)})` : ''))));
      const k = KNOWN.EEPROM[addr];
      assistBox.append(el('div', {style: 'display:flex;flex-wrap:wrap;gap:6px;align-items:center;border-bottom:1px solid #3a3a3a;padding:6px 0'},
        el('span', {style: 'font-family:monospace;min-width:210px'}, `EEPROM 0x${hex(addr)}: ${a} → ${b}` + (k ? ` (${k[0]})` : '')),
        sel, button('Zuordnen', () => { const p = all.find((x) => x.code === sel.value); if (p) assignParam(p, addr); else say('Parameter wählen.', 'err'); }, BTN_SMALL)));
    }
  }

  const mapIo = el('div', {style: BOX},
    el('strong', null, 'Zuordnungen sichern'), el('br'),
    button('Alle Parameter exportieren (JSON)', () => {
      const params = [];
      for (const g of GROUPS) for (const p of g.params) {
        const m = mappingOf(p);
        const hasAddr = m && Number.isInteger(m.addr);
        const confirmed = !!(map[p.code] || (p.fixed && p.fixed.status === 'ok'));
        const status = confirmed ? 'bestätigt'
                     : hasAddr ? 'unbestätigt (zugeordnet)'
                     : 'unbestätigt (keine Adresse)';
        const source = map[p.code] ? 'eigene Zuordnung' : (p.fixed ? 'eingebaut' : null);
        const v = hasAddr ? valueOf('EEPROM', m.addr) : null;
        params.push({
          group: g.id, groupName: g.name, code: p.code, name: p.name || p.code,
          addr: hasAddr ? m.addr : null, hex: hasAddr ? '0x' + hex(m.addr) : null,
          factor: m ? (m.factor ?? 1) : null, offset: m ? (m.offset ?? 0) : null,
          min: m ? m.min : null, max: m ? m.max : null,
          confirmed, status, source, blocked: !!p.blocked,
          note: m ? (m.note || '') : '', value_roh: v ? v.v : null
        });
      }
      const out = {version: 2, exported: new Date().toISOString(), stove: 'Extraflame Diadema IDRO',
        summary: {gesamt: params.length, bestaetigt: params.filter((x) => x.confirmed).length,
                  unbestaetigt: params.filter((x) => !x.confirmed).length},
        map, parameters: params};
      download('Diadema_Techniker_Zuordnung.json', JSON.stringify(out, null, 2), 'application/json');
    }),
    (() => {
      const f = el('input', {type: 'file', accept: '.json', style: 'margin:4px'});
      f.addEventListener('change', async () => {
        try {
          const d = JSON.parse(await f.files[0].text());
          const m = d.map || d;
          const clean = {};
          for (const [code, v] of Object.entries(m)) {
            const okCode = GROUPS.some((g) => g.params.some((p) => p.code === code && !p.blocked && !(p.fixed && p.fixed.status === 'ok')));
            const f = v.factor ?? 1, o = v.offset ?? 0;
            if (okCode && Number.isInteger(v.addr) && v.addr >= 0 && v.addr <= 255 && Number.isFinite(f) && f !== 0 && Number.isFinite(o) && Number.isFinite(v.min) && Number.isFinite(v.max) && v.min <= v.max) clean[code] = {addr: v.addr, factor: f, offset: o, min: v.min, max: v.max, at: v.at};
          }
          map = clean; saveJSON(MAP_KEY, map);
          say(`${Object.keys(clean).length} Zuordnungen importiert.`, 'ok'); renderAll();
        } catch (e) { say('Import fehlgeschlagen: ' + e.message, 'err'); }
        f.value = '';
      });
      return el('label', null, ' Import: ', f);
    })());
  overlay.append(mapIo);

  // ----- Mit Backup vergleichen & zurueckschreiben -----
  function rememberBackup() { /* Backups aendern die Originalwerte nicht mehr automatisch */ }
  function parseBackupText(text) {
    const ee = new Array(256).fill(undefined);
    const one = text.replace(/\s+/g, '');
    if (/^[0-9A-F]{512}$/i.test(one)) return Array.from({length: 256}, (_, i) => parseInt(one.substr(i * 2, 2), 16));
    for (const line of text.split(/\r?\n/)) {
      let m = line.match(/^\s*([0-9A-F]{2})=([0-9A-F]{2})\s*$/i);
      if (m) { ee[parseInt(m[1], 16)] = parseInt(m[2], 16); continue; }
      m = line.match(/^\s*EEPROM\s+0x20:([0-9A-F]{2})\s+((?:[0-9A-F]{2}\s*){16})$/i);
      if (m) { const base = parseInt(m[1], 16); m[2].trim().split(/\s+/).forEach((h, i) => { ee[base + i] = parseInt(h, 16); }); continue; }
      m = line.match(/^\s*EEPROM\s+0x20:[0-9A-F]{2}-[0-9A-F]{2}\s+\|(.*)$/i);
      if (m) for (const x of m[1].matchAll(/\b([0-9A-F]{2})=([0-9A-F]{2})\b/gi)) ee[parseInt(x[1], 16)] = parseInt(x[2], 16);
    }
    return ee.every((v) => Number.isInteger(v)) ? ee : null;
  }
  // Zaehler / Timer / Uhr: aendern sich von selbst, nie zurueckschreiben
  const SELF_CHANGING = (a) => (a >= 0xD0 && a <= 0xEF) || (a >= 0xF8 && a <= 0xFD);
  const restoreBox = el('div', {style: BOX});
  overlay.append(restoreBox);
  function renderRestore() {
    const f = el('input', {type: 'file', accept: '.txt', style: 'margin:4px'});
    f.addEventListener('change', async () => {
      const ee = f.files[0] ? parseBackupText(await f.files[0].text()) : null;
      if (!ee) { say('Datei enthält keine 256 EEPROM-Werte (Backup-TXT oder Dump-TXT verwenden).', 'err'); return; }
      if (!confirm((espOriginal ? 'Hinweis: Das ORIGINAL-Backup aus HA hat Vorrang; die Datei gilt nur für Adressen ohne HA-Original.\n\n' : '') + `Werte aus „${f.files[0].name}" als ORIGINALWERTE zum Zurückspielen übernehmen?\n(Ersetzt die eingebauten Originale vom 14.12.; am Display bestätigte Werte bleiben.)`)) { f.value = ''; return; }
      backupData = {at: Date.now(), source: 'Datei ' + f.files[0].name, ee, override: true}; saveJSON(BACKUP_DATA_KEY, backupData);
      say('Originalwerte übernommen aus ' + f.files[0].name, 'ok'); renderAll();
    });
    restoreBox.replaceChildren(el('strong', null, 'Original zurückspielen'),
      el('p', {style: 'font-size:13px;color:#bbb;margin:4px 0'}, 'Zeigt jede EEPROM-Adresse, die vom Originalwert abweicht. Original = am Display bestätigter Wert, sonst Wert aus dem Backup. „Zurück" schreibt den Originalwert – auch für nicht zugeordnete Adressen. Zähler/Uhr (0xD0–0xEF, 0xF8–0xFD) werden nie zurückgeschrieben.'),
      el('div', null, 'Originalwerte: ' + (espOriginal ? 'ORIGINAL-Backup aus Home Assistant' : backupData && backupData.override ? backupData.source : 'eingebaut (Backup 14.12.2026 09:57)'), el('label', null, '  · Originale aus Datei laden (z.B. ORIGINAL-Datei): ', f)));
    if (!current && !Object.keys(store.EEPROM).length) { restoreBox.append(el('div', {style: 'color:#bbb'}, 'Für den Vergleich zuerst „Werte aktualisieren".')); return; }
    const rows = [];
    for (let a = 0; a < 256; a++) {
      const o = originalOf(a), c = valueOf('EEPROM', a)?.v;
      if (!o || c === undefined || o.v === c) continue;
      rows.push([a, o.v, c, o.src]);
    }
    const writable = rows.filter(([a]) => !SELF_CHANGING(a));
    restoreBox.append(el('div', {style: 'margin:6px 0'},
      writable.length ? button(`⟲ Alles auf Original zurückspielen (${writable.length} Werte)`, () => restoreAll(writable), BTN + ';border-color:#86efac') : ''));
    if (!rows.length) { restoreBox.append(el('div', {style: 'color:#86efac'}, '✓ EEPROM entspricht dem Original.')); return; }
    // Lange Liste einklappbar (standardmaessig zu), damit es uebersichtlich bleibt.
    const details = el('details', {style: 'margin-top:8px'});
    details.append(el('summary', {style: 'cursor:pointer;user-select:none;padding:6px 10px;background:#242424;border:1px solid #3a3a3a;border-radius:6px;font-size:13px;color:#eee'},
      `${rows.length} abweichende Adresse${rows.length === 1 ? '' : 'n'} anzeigen / ausblenden`));
    for (const [a, b, c, src] of rows) {
      const pn = paramNameFor(a), k = KNOWN.EEPROM[a];
      const self = SELF_CHANGING(a);
      details.append(el('div', {style: 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;border-bottom:1px solid #3a3a3a;padding:5px 0;font-size:13px' + (self ? ';color:#888' : '')},
        el('span', {style: 'font-family:monospace;min-width:260px'}, `0x${hex(a)}: Original ${b} (${src}) · jetzt ${c}` + (pn ? `  (${pn})` : k ? `  (${k[0]})` : '')),
        self ? el('span', null, 'Zähler/Uhr – bleibt') :
          button(`Zurück auf ${b}`, () => restoreOriginal(a, b, c, pn ? pn.split(' ')[0] : ''), BTN_SMALL + ';border-color:#86efac')));
    }
    restoreBox.append(details);
  }

  async function restoreAll(rows) {
    if (scanPending || jobBusy) return;
    const list = rows.map(([a, b, c]) => `0x${hex(a)}: ${c} → ${b}` + (paramNameFor(a) ? ` (${paramNameFor(a).split(' ')[0]})` : '')).join('\n');
    const typed = prompt(`Diese ${rows.length} EEPROM-Werte auf ORIGINAL zurückschreiben?\n\n${list}\n\nJeder Wert wird vorher gelesen und danach zurückgelesen (ca. 5 s pro Wert).\nZur Bestätigung ORIGINAL eintippen:`);
    if ((typed || '').trim().toUpperCase() !== 'ORIGINAL') { say('Abgebrochen.'); return; }
    if (await refreshWriteEnable() !== true) {
      try { await post('/switch/' + enc(ESP.enable) + '/turn_on'); } catch (e) { say('Schreibfreigabe nicht schaltbar: ' + e.message, 'err'); return; }
      if (await refreshWriteEnable() !== true) { say('Schreibfreigabe ließ sich nicht einschalten.', 'err'); return; }
    }
    let ok = 0;
    for (const [i, [a, b, c]] of rows.entries()) {
      say(`Zurückspielen ${i + 1}/${rows.length}: 0x${hex(a)} → ${b} …`, 'warn');
      let w;
      try { w = await espJob(`W;EE;${hex(a)};${hex(b)};${hex(c)}`); } catch (e) { say(`Abbruch bei 0x${hex(a)}: ${e.message}`, 'err'); renderAll(); return; }
      journal.unshift({t: Date.now(), code: paramNameFor(a) ? paramNameFor(a).split(' ')[0] : 'EE' + hex(a), label: 'Original zurückgespielt', addr: a, old: c, value: b, rb: w.rb, status: w.status, message: w.message});
      saveJSON(JOURNAL_KEY, journal);
      if (w.status !== 'OK') { say(`Abbruch bei 0x${hex(a)}: ${w.status} – ${w.message}. ${ok} Werte waren erfolgreich.`, 'err'); renderAll(); return; }
      ok++;
    }
    say(`✓ ${ok} Werte auf Original zurückgespielt und zurückgelesen. Das AKTUELL-Backup in HA wird automatisch aktualisiert.`, 'ok');
    renderAll();
  }

  async function makeOriginal() {
    if (espOriginal) { say('ORIGINAL-Backup existiert bereits – es wird nie überschrieben.', 'err'); return; }
    if (espSnap.count !== 256) { say('Zuerst „🔄 Werte aktualisieren" – das EEPROM-Abbild im ESP32 muss vollständig sein.', 'err'); return; }
    const ts = Object.values(store.EEPROM).map((x) => x.at);
    const diffs = [];
    for (let a = 0; a < 256; a++) {
      if (SELF_CHANGING(a)) continue;
      const o = ORIG[a] || {v: ORIGINAL_EEPROM[a]}, c = valueOf('EEPROM', a)?.v;
      if (c !== undefined && c !== o.v) diffs.push(`0x${hex(a)}: jetzt ${c}, bekanntes Original ${o.v}` + (paramNameFor(a) ? ` (${paramNameFor(a).split(' ')[0]})` : ''));
    }
    let text = 'ORIGINAL-Backup EINMALIG in Home Assistant anlegen?\nDie Datei wird danach nie mehr überschrieben.\n\nStand der Werte: ' + (ts.length ? fmtAge(Math.min(...ts)) : '?');
    if (diffs.length) text += `\n\n⚠ ${diffs.length} Werte weichen von den bekannten Originalen ab:\n` + diffs.slice(0, 15).join('\n') + (diffs.length > 15 ? '\n…' : '') +
      '\n\nEmpfehlung: ABBRECHEN, zuerst „Alles auf Original zurückspielen", dann erneut.';
    text += '\n\nZur Bestätigung ORIGINAL eintippen:';
    const typed = prompt(text);
    if ((typed || '').trim().toUpperCase() !== 'ORIGINAL') { say('Abgebrochen.'); return; }
    try {
      const r = await espJob('B;ORIGINAL');
      if (r.status !== 'OK') { say(`${r.status}: ${r.message}`, 'err'); return; }
      downloadImage('ORIGINAL', Array.from({length: 256}, (_, a) => valueOf('EEPROM', a)?.v));
      say('✓ ORIGINAL-Backup an Home Assistant gesendet (/config/esphome/micronova_backup/Diadema_ORIGINAL_EEPROM.txt) und auf diesen Rechner heruntergeladen.', 'ok');
      setTimeout(() => loadEspSnapshot(true), 2000);
    } catch (e) { say(e.message, 'err'); }
  }

  function downloadImage(kind, arr) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    download(`Diadema_${kind}_EEPROM_${stamp}.txt`, `# Diadema IDRO Micronova EEPROM 0x20:00-FF ${kind} ${new Date().toLocaleString()}\n` +
      arr.map((v, i) => hex(i) + '=' + hex(v)).join('\n') + '\n');
  }

  const haBackupBox = el('div', {style: BOX},
    el('strong', null, 'Backups in Home Assistant'),
    el('p', {style: 'font-size:13px;color:#bbb;margin:4px 0'},
      'Ablage: /config/esphome/micronova_backup/ (benötigt micronova_backup_ha.yaml in HA). ORIGINAL wird einmalig angelegt und nie überschrieben. ' +
      'AKTUELL wird nach jeder Änderung automatisch gesichert (plus Verlauf) und beim Neustart des ESP32 wieder eingelesen.'),
    button('ORIGINAL-Backup erstellen (einmalig)', () => makeOriginal(), BTN + ';border-color:#f59e0b'),
    button('Original-Datei herunterladen', () => {
      if (!espOriginal) { say('Noch kein ORIGINAL-Backup vorhanden.', 'err'); return; }
      downloadImage('ORIGINAL', espOriginal);
    }),
    button('AKTUELL jetzt in HA sichern', async () => {
      try { const r = await espJob('B;AKTUELL'); say(r.status === 'OK' ? '✓ ' + r.message : `${r.status}: ${r.message}`, r.status === 'OK' ? 'ok' : 'err'); }
      catch (e) { say(e.message, 'err'); }
    }),
    button('Aktuelle Werte als Datei herunterladen', () => {
      if (Object.keys(store.EEPROM).length !== 256) { say('Zuerst „🔄 Werte aktualisieren".', 'err'); return; }
      downloadImage('AKTUELL', Array.from({length: 256}, (_, a) => valueOf('EEPROM', a)?.v));
    }));
  overlay.append(haBackupBox);

  // ----- Dump & Firmware-Version -----
  const dumpBox = el('div', {style: BOX});
  const verIn = el('input', {placeholder: 'z.B. 34 für „FIRMWARE V34"', style: 'width:190px;padding:7px;margin:0 6px;background:#151515;color:#fff;border:1px solid #555;border-radius:5px'});
  const verOut = el('div', {style: 'font-family:monospace;font-size:13px;white-space:pre-wrap;margin-top:6px'});
  dumpBox.append(
    el('strong', null, 'Ofen-Dump & Firmware-Version'),
    el('p', {style: 'font-size:13px;color:#bbb'},
      'Über den Micronova-Bus sind nur RAM (256 Byte) und EEPROM (256 Byte) lesbar. Das Ofenprogramm selbst (Flash des Mikrocontrollers) ist über diesen Bus nicht auslesbar; ' +
      'Extraflame programmiert die Karte mit dem Service-Kit 009278260 (Handbuch S. 21). Der „Dump" hier ist daher der vollständige Daten-Dump RAM + EEPROM.'),
    button('Kompletten Dump speichern (TXT + JSON)', () => {
      if (!current || Object.keys(current.RAM).length !== 256 || Object.keys(current.EEPROM).length !== 256) { say('Dump braucht einen vollständigen 512er-Scan („Register aktualisieren").', 'err'); return; }
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const lines = [];
      for (const bank of ['RAM', 'EEPROM']) for (let r = 0; r < 256; r += 16) {
        lines.push(`${bank.padEnd(6)} 0x${bank === 'RAM' ? '00' : '20'}:${hex(r)}  ` + Array.from({length: 16}, (_, i) => hex(current[bank][r + i])).join(' '));
      }
      download(`Diadema_Dump_${stamp}.txt`, `# Diadema IDRO Micronova Dump ${new Date().toISOString()}\n# Quelle: ${source}\n` + lines.join('\n') + '\n');
      download(`Diadema_Dump_${stamp}.json`, JSON.stringify({created: new Date().toISOString(), source,
        ram: Array.from({length: 256}, (_, i) => current.RAM[i]), eeprom: Array.from({length: 256}, (_, i) => current.EEPROM[i]), mapping: map}, null, 1), 'application/json');
      backupSavedAt = new Date(); saveJSON(BACKUP_KEY, backupSavedAt.getTime()); rememberBackup('Backup ' + backupSavedAt.toLocaleString()); updateStatusBox(); say('Dump (RAM + EEPROM) gespeichert – gilt auch als EEPROM-Backup.', 'ok');
    }),
    el('div', {style: 'margin-top:8px'}, 'Firmware-Version suchen: am Display steht „FIRMWARE Vxx" über der PG-Liste. Zahl eingeben:', verIn,
      button('Im Scan suchen', () => {
        const n = parseInt(verIn.value.replace(/\D/g, ''), 10);
        if (!current) { say('Zuerst einen Scan laden.', 'err'); return; }
        if (!Number.isInteger(n) || n < 0 || n > 255) { say('Versionsnummer 0…255 eingeben.', 'err'); return; }
        const bcd = n <= 99 ? parseInt(String(n), 16) : -1;
        const hits = [];
        for (const bank of ['EEPROM', 'RAM']) for (let i = 0; i < 256; i++) {
          const v = current[bank][i];
          if (v === n) hits.push(`${bank} 0x${hex(i)} = ${v} (dezimal)`);
          else if (v === bcd) hits.push(`${bank} 0x${hex(i)} = 0x${hex(v)} (BCD)`);
        }
        verOut.textContent = hits.length
          ? `${hits.length} Kandidat(en). Eine Versionsadresse ist nicht dokumentiert – Kandidaten, die in mehreren Scans gleich bleiben und nicht zu einem Parameter gehören, sind die wahrscheinlichsten:\n` + hits.join('\n')
          : 'Kein Byte mit diesem Wert – die Version liegt vermutlich nicht im lesbaren RAM/EEPROM.';
      }, BTN_SMALL)),
    verOut);
  overlay.append(dumpBox);

  const journalBox = el('div', {style: BOX});
  overlay.append(journalBox);
  function renderJournal() {
    journalBox.replaceChildren(el('strong', null, 'Schreibjournal (dieser Browser)'));
    if (!journal.length) { journalBox.append(el('div', {style: 'color:#bbb'}, 'Noch keine Schreibvorgänge.')); return; }
    for (const [i, j] of journal.slice(0, 30).entries()) {
      const canUndo = j.status === 'OK' && j.rb === j.value && i === journal.findIndex((x) => x.addr === j.addr);
      journalBox.append(el('div', {style: 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;border-bottom:1px solid #3a3a3a;padding:5px 0;font-size:13px'},
        el('span', {style: 'font-family:monospace'}, `${new Date(j.t).toLocaleString()}  ${j.code}  0x${hex(j.addr)}: ${j.old} → ${j.value}  rb=${j.rb}  ${j.status}`),
        canUndo ? button('Rückgängig', async () => {
          try {
            await guardedWrite({code: j.code, label: 'Rückgängig', addr: j.addr, min: 0, max: 255, zone: 'safe', fixedRaw: j.old, expectOld: j.value});
          } catch (e) { say(e.message, 'err'); }
        }, BTN_SMALL) : ''));
    }
    journalBox.append(button('Journal als TXT', () => download('Diadema_Schreibjournal.txt',
      journal.map((j) => `${new Date(j.t).toISOString()};${j.code};0x${hex(j.addr)};${j.old};${j.value};${j.rb};${j.status};${j.message}`).join('\n')), BTN_SMALL));
  }

  // ============================================================
  // Scan / Backup / Registertabelle (aus V7, erweitert)
  // ============================================================
  overlay.append(el('h3', null, 'Registerscan'));
  const scanStatus = el('p', null, 'Noch kein Scan geladen.');
  const input = el('textarea', {placeholder: 'Vollständigen Scan hier einfügen oder letzten Scanner-Bericht übernehmen', style: 'width:100%;height:100px;background:#080808;color:#e9e9e9;box-sizing:border-box'});
  const actions = el('div');
  const progress = el('p', {'aria-live': 'polite'});
  overlay.append(scanStatus, input, actions, progress);

  function parse(s) {
    const maps = {RAM: {}, EEPROM: {}};
    for (const line of s.split(/\r?\n/)) {
      const m = line.match(/^\s*(RAM|EEPROM)\s+0x(?:00|20):[0-9A-F]{2}-[0-9A-F]{2}\s+\|(.*)$/i);
      if (!m) continue;
      for (const x of m[2].matchAll(/\b([0-9A-F]{2})=([0-9A-F]{2})(?=\*?\s|\*?$)/gi)) maps[m[1].toUpperCase()][parseInt(x[1], 16)] = parseInt(x[2], 16);
    }
    return maps;
  }
  function saveEepromBackup(auto) {
    if (!current || Object.keys(current.EEPROM).length !== 256) { scanStatus.textContent = 'Backup verweigert: 256 gültige EEPROM-Bytes erforderlich.'; say('Backup braucht einen vollständigen EEPROM-Scan („Werte aktualisieren").', 'err'); return; }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    download(`Diadema_EEPROM_Backup_${stamp}.txt`, Array.from({length: 256}, (_, i) => hex(i) + '=' + hex(current.EEPROM[i])).join('\n'));
    backupSavedAt = new Date(); saveJSON(BACKUP_KEY, backupSavedAt.getTime()); updateStatusBox();
    say(auto ? 'Werte aktualisiert · Backup im ESP32 gespeichert · Backup-Datei auf diesen Rechner heruntergeladen.' : 'EEPROM-Backup gespeichert.', 'ok');
  }

  function load() {
    const p = parse(input.value);
    if (!Object.keys(p.RAM).length && !Object.keys(p.EEPROM).length) { scanStatus.textContent = 'Keine gültigen Scanwerte erkannt.'; return; }
    // Nur-EEPROM-Scan: vorhandene RAM-Werte behalten
    current = {RAM: Object.keys(p.RAM).length ? p.RAM : (current?.RAM || {}), EEPROM: Object.keys(p.EEPROM).length ? p.EEPROM : (current?.EEPROM || {})};
    for (const bank of ['RAM', 'EEPROM']) for (const [a, v] of Object.entries(p[bank])) remember(bank, Number(a), v, 'Scan');
    if (p.RAM[0x21] !== undefined) lastStove = p.RAM[0x21];
    renderAll();
  }

  let scanKind = 'ALL';
  let pendingAutoBackup = false;
  async function startScan(kind) {
    if (scanPending || jobBusy) return;
    const ee = kind === 'EE';
    const ram = kind === 'RAM';
    const short = ee || ram;                 // Einzelbank = ca. 30 s, RAM+EEPROM = ca. 1 min
    const area = ee ? 'EEPROM 0x20 - ALLE 256' : ram ? 'RAM 0x00 - ALLE 256' : 'RAM + EEPROM - ALLE 512';
    const was = ee ? 'EEPROM-Werte (Parameter)' : ram ? 'RAM-Werte (Live-Register)' : 'RAM + EEPROM';
    if (!confirm(short ? 'Alle ' + was + ' neu einlesen? Nur LESEN, ca. 30 Sekunden.\nDer Ofen heizt normal weiter; Anzeigen in Web/Home Assistant pausieren kurz.' :
      'Kompletten Scan starten (RAM + EEPROM, nur LESEN, ca. 1 Minute)?\n\nDer Ofen heizt normal weiter – er regelt sich selbst. Während des Scans pausiert nur die ESP32-Abfrage: Anzeigen in Web/Home Assistant bleiben ca. 1 Minute stehen, Befehle (z.B. Wochenplan) werden erst danach ausgeführt.')) return;
    scanKind = kind; scanPending = true; updateLocks();
    const show = (t) => { progress.textContent = t; say(t, 'warn'); };
    show(short ? was + ' werden eingelesen (ca. 30 s) …' : 'Scan wird angefordert …');
    try {
      await post('/select/' + enc('Scan Bereich') + '/set?option=' + enc(area));
      await post('/button/' + enc('SCAN STARTEN') + '/press');
      show(short ? 'Warte auf 256 ' + (ee ? 'EEPROM' : 'RAM') + '-Werte (ca. 30 s) …' : 'Scan angefordert. Warte auf vollständigen Bericht (512 Register) …');
      watchdog = setTimeout(() => { scanPending = false; updateLocks(); show('Kein vollständiger Bericht empfangen. Scannerstatus auf Hauptseite prüfen.'); }, 300000);
    } catch (e) { scanPending = false; updateLocks(); show('Anforderung nicht bestätigt: ' + e.message + '. Scannerstatus prüfen.'); }
  }
  const refreshEE = button('🔄 Werte aktualisieren (EEPROM, ~30 s)', () => startScan('EE'));
  const refresh = button('Register aktualisieren', async () => {
    if (scanPending || jobBusy) return;
    if (!confirm('Kompletten Scan starten (nur LESEN, ca. 1 Minute)?\n\nDer Ofen heizt normal weiter – er regelt sich selbst. Während des Scans pausiert nur die ESP32-Abfrage: Anzeigen in Web/Home Assistant bleiben ca. 1 Minute stehen, Befehle (z.B. Wochenplan) werden erst danach ausgeführt.')) return;
    scanPending = true; updateLocks(); progress.textContent = 'Scan wird angefordert …';
    try {
      await post('/select/' + enc('Scan Bereich') + '/set?option=' + enc('RAM + EEPROM - ALLE 512'));
      await post('/button/' + enc('SCAN STARTEN') + '/press');
      progress.textContent = 'Scan angefordert. Warte auf vollständigen Bericht (512 Register) …';
      watchdog = setTimeout(() => { scanPending = false; updateLocks(); progress.textContent = 'Kein vollständiger Bericht empfangen. Scannerstatus auf Hauptseite prüfen; nicht automatisch erneut starten.'; }, 300000);
    } catch (e) { scanPending = false; updateLocks(); progress.textContent = 'Anforderung nicht bestätigt: ' + e.message + '. Scannerstatus prüfen.'; }
  });

  window.addEventListener('micronova-scan-report', (e) => {
    if (typeof e.detail !== 'string') return;
    const p = parse(e.detail);
    if (scanPending) {
      e.preventDefault();
      const okAll = Object.keys(p.RAM).length === 256 && Object.keys(p.EEPROM).length === 256;
      const okEE = Object.keys(p.EEPROM).length === 256;
      const okRAM = Object.keys(p.RAM).length === 256;
      const ok = scanKind === 'EE' ? okEE : scanKind === 'RAM' ? okRAM : okAll;
      if (!ok) { progress.textContent = 'Unvollständiger Bericht; warte auf vollständigen Scan.'; return; }
      clearTimeout(watchdog); scanPending = false; updateLocks();
      progress.textContent = scanKind === 'EE' ? '256 EEPROM-Werte empfangen.' : scanKind === 'RAM' ? '256 RAM-Werte empfangen.' : '512 Register empfangen.';
      say(progress.textContent + ' Alle Werte aktualisiert.', 'ok');
      pendingAutoBackup = true;
    }
    if (overlay.style.display !== 'none') e.preventDefault();
    input.value = e.detail; source = 'Scanner-Bericht'; load();
    if (pendingAutoBackup) {
      pendingAutoBackup = false;
      if (autoDl.checked && current && Object.keys(current.EEPROM).length === 256) saveEepromBackup(true);
      setTimeout(() => loadEspSnapshot(false), 3000);
    }
  });

  paramHead.insertBefore(refreshEE, valInfo);
  actions.append(refresh,
    button('RAM 0x00 scannen', () => startScan('RAM'), BTN + ';border-color:#93c5fd'),
    button('EEPROM 0x20 scannen', () => startScan('EE'), BTN + ';border-color:#93c5fd'),
    button('Letzten Scan übernehmen', () => { const a = document.getElementById('micronova-scan-report-v5-fix5'); if (a && a.value) { input.value = a.value; source = 'Scanner-Bericht'; load(); } else scanStatus.textContent = 'Kein Bericht im Scanner-Popup. Bitte dort einen Scan öffnen oder hier einfügen.'; }),
    button('Text auswerten', () => { source = 'Manueller Import'; load(); }),
    button('Als Vergleich merken', () => { if (current) { baseline = JSON.parse(JSON.stringify(current)); say('Vergleich gemerkt.', 'ok'); renderAll(); } else say('Zuerst einen Scan laden.', 'err'); }),
    button('EEPROM-Backup TXT', () => saveEepromBackup(false)));
  const file = el('input', {type: 'file', accept: '.txt,.log'});
  file.onchange = async () => { if (file.files[0]) { input.value = await file.files[0].text(); source = 'Datei: ' + file.files[0].name; load(); } };
  actions.append(file);

  const search = el('input', {placeholder: 'Register suchen (z.B. 0x0C, Uhr, OX)', style: 'display:block;width:min(100%,480px);padding:10px;margin:12px 0;background:#1f1f1f;color:white;border:1px solid #555;border-radius:6px', oninput: () => renderTable()});
  const changed = el('input', {type: 'checkbox', onchange: () => renderTable()});
  overlay.append(search, el('label', null, changed, ' Nur geänderte Register'));
  const output = el('div');
  overlay.append(output);

  function paramNameFor(addr) {
    for (const g of GROUPS) for (const p of g.params) { const m = mappingOf(p); if (m && m.addr === addr) return p.code + (p.name !== p.code ? ' ' + p.name : ''); }
    return '';
  }
  function renderTable() {
    output.replaceChildren();
    if (!current) return;
    const q = search.value.trim().toLowerCase();
    scanStatus.textContent = `Scan geladen: RAM ${Object.keys(current.RAM).length}/256 | EEPROM ${Object.keys(current.EEPROM).length}/256 | ${baseline ? 'Vergleich aktiv' : 'Kein Vergleich'}. Momentaufnahme, nicht live. Quelle: ${source}.`;
    for (const bank of ['RAM', 'EEPROM']) {
      const d = el('details', {open: !!q || changed.checked || bank === 'EEPROM'});
      d.append(el('summary', null, bank + ' – Registerübersicht'));
      const t = el('table', {style: 'width:100%;border-collapse:collapse;font:14px monospace'});
      const h = el('tr');
      for (const x of ['Adresse', 'Parameter / Diagnose', 'HEX', 'Dezimal', 'Bedeutung', 'Vergleich', 'Status']) h.append(el('th', null, x));
      t.append(h);
      for (let i = 0; i < 256; i++) {
        const v = current[bank][i], b = baseline?.[bank][i];
        const k = KNOWN[bank][i];
        const pn = bank === 'EEPROM' ? paramNameFor(i) : '';
        const name = pn || (k ? k[0] + (k[1] === 'ox' ? '' : '') : 'Nicht zugeordnet');
        if (q && ![bank, '0x' + hex(i), hex(i), name].join(' ').toLowerCase().includes(q)) continue;
        if (changed.checked && !(v !== undefined && b !== undefined && v !== b)) continue;
        const r = el('tr');
        for (const x of ['0x' + hex(i), name, hex(v), v === undefined ? '—' : String(v), k && v !== undefined ? k[2](v) : '', hex(b),
          v !== undefined && b !== undefined ? (v === b ? 'gleich' : 'geändert') : '—']) {
          r.append(el('td', {style: 'padding:4px;border-bottom:1px solid #444;text-align:center'}, x));
        }
        if (k && k[1] === 'ox') r.style.color = '#a3a3a3';
        if (pn) r.style.color = '#86efac';
        if (v !== undefined && b !== undefined && v !== b) r.style.background = '#68451d';
        t.append(r);
      }
      d.append(t); output.append(d);
    }
    output.append(el('p', {style: 'font-size:12px;color:#bbb'}, 'Grün = eigene Zuordnung · Grau = OpenXtraflame-Kandidat (nicht an der IDRO geprüft)'));
  }

  function updateLocks() {
    refresh.disabled = scanPending || jobBusy; refreshEE.disabled = scanPending || jobBusy;
    for (const b of overlay.querySelectorAll('button')) {
      if (b === refresh || b === refreshEE) continue;
      if (/^(Lesen|Schreiben|Original|Bestätigen|⟲ Alles.*|ORIGINAL-Backup erstellen.*|AKTUELL jetzt.*|Live lesen|Ofenstatus lesen|Rückgängig|Zurück auf \d+|0x3[34] live lesen)$/.test(b.textContent)) b.disabled = jobBusy || scanPending;
    }
  }
  function renderAll() { renderParams(); renderAssistant(); renderRestore(); renderJournal(); renderTable(); updateStatusBox(); updateLocks(); }

  // ---------- Oeffnen ----------
  if (store.RAM[0x21]) lastStove = store.RAM[0x21].v;
  const openBtn = button('🔧 TECHNIKERMENÜ', () => {
    overlay.style.display = 'block';
    pollTech(); refreshWriteEnable(); loadEspSnapshot(false);
    const a = document.getElementById('micronova-scan-report-v5-fix5');
    if (!current && a?.value) { input.value = a.value; source = 'Scanner-Bericht'; load(); }
  });
  openBtn.id = 'tech-v1-open';
  // Exakt der Knopf-Stil von vorher (V7), damit die Hauptseite unveraendert bleibt.
  openBtn.style.cssText = 'padding:10px;margin:4px;border:1px solid #777;border-radius:6px;background:#303030;color:white;cursor:pointer;position:fixed;bottom:68px;right:16px;z-index:2147483000';
  document.body.append(openBtn);

  renderAll();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once: true});
else init();
})();
// ============================================================
// MENUE-KNOEPFE: Gruppen aus der Hauptseite in eigene Menues
//
// Die ESPHome-Gruppen (tab-header + tab-container) werden auf der
// Hauptseite ausgeblendet und per Knopf in einem dunklen Fenster
// angezeigt - mit den ORIGINALEN ESPHome-Bedienelementen.
// Keine eigene Netzwerkverbindung, nur DOM.
// ============================================================
(() => {
'use strict';
if (window.__micronovaGroupMenus) return;
window.__micronovaGroupMenus = true;

// key: Vergleich ohne Leerzeichen/Satzzeichen, Grossschrift
const MENUS = [
  {key: 'TECHNIKERINTERN', label: '🧩 TECHNIK INTERN'},
  {key: 'LEISTUNGSPLAN', label: '⚡ LEISTUNGSPLAN'},
  {key: 'WOCHENPLAN', label: '📅 WOCHENPLAN'},
  {key: 'TAGUHRZEIT', label: '🕒 TAG / UHRZEIT'},
  {key: 'OFENSTATUSLOG', label: '📋 OFENSTATUS LOG'}
];
// Nur ausblenden, kein eigenes Menue (steckt schon im Technikermenue)
const HIDE_ONLY = ['REGISTERSCANNER'];

const norm = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9ÄÖÜ]/g, '');
const matchKey = (title) => {
  const n = norm(title);
  if (HIDE_ONLY.some((k) => n.includes(k))) return 'HIDE';
  const m = MENUS.find((x) => n.includes(x.key));
  return m ? m.key : null;
};

function openRoots() {
  const roots = [document];
  const walk = (root) => {
    let els = [];
    try { els = root.querySelectorAll('*'); } catch (_) { return; }
    for (const el of els) if (el.shadowRoot) { roots.push(el.shadowRoot); walk(el.shadowRoot); }
  };
  walk(document);
  return roots;
}

// key -> {header, container, home(Kommentar-Platzhalter), root}
const groups = new Map();

function scan() {
  for (const root of openRoots()) {
    let headers = [];
    try { headers = root.querySelectorAll('.tab-header'); } catch (_) { continue; }
    for (const h of headers) {
      if (h.closest && h.closest('.mn-menu-overlay')) continue;
      const key = matchKey(h.textContent);
      if (!key) continue;
      const c = h.nextElementSibling;
      if (!c || !c.classList.contains('tab-container')) continue;
      h.style.display = 'none';
      c.style.display = 'none';
      if (key !== 'HIDE') groups.set(key, {header: h, container: c, root, title: h.textContent.trim()});
    }
  }
  // Sichtbare Knoepfe lueckenlos ueber "TECHNIKERMENUE" stapeln
  let slot = 0;
  for (const m of MENUS) {
    const b = document.getElementById('mn-menu-btn-' + m.key);
    if (!b) continue;
    const show = groups.has(m.key);
    b.style.display = show ? '' : 'none';
    if (show) b.style.bottom = (120 + slot++ * 52) + 'px';
  }
}

function ensureStyle(root) {
  if (root.querySelector && root.querySelector('#mn-menu-style')) return;
  const st = document.createElement('style');
  st.id = 'mn-menu-style';
  st.textContent = `
    .mn-menu-overlay{position:fixed;inset:0;z-index:2147483640;background:rgba(0,0,0,.74);overflow:auto;padding:18px;box-sizing:border-box}
    .mn-menu-panel{max-width:960px;margin:18px auto;background:#151515;color:#f2f2f2;border:1px solid #555;border-radius:10px;padding:18px;box-sizing:border-box;box-shadow:0 14px 45px rgba(0,0,0,.58)}
    .mn-menu-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
    .mn-menu-title{font-size:20px;font-weight:700}
    .mn-menu-close{min-height:38px;padding:6px 14px;border:1px solid #686868;border-radius:6px;background:#292929;color:#fff;cursor:pointer;font-size:14px}
    .mn-menu-panel .tab-header{display:none!important}
    .mn-menu-panel .tab-container{display:block!important}
    .mn-menu-panel .entity-row > div{overflow-wrap:anywhere;word-break:break-all;min-width:0}`;
  if (root === document) document.head.append(st); else root.append(st);
}

let open = null;   // {g, overlay, placeholder}

function closeMenu() {
  if (!open) return;
  const {g, overlay, placeholder} = open;
  // Elemente exakt an ihren Platz zurueck und wieder ausblenden
  placeholder.parentNode.insertBefore(g.header, placeholder);
  placeholder.parentNode.insertBefore(g.container, placeholder);
  placeholder.remove();
  g.header.style.display = 'none';
  g.container.style.display = 'none';
  overlay.remove();
  open = null;
}

function openMenu(key) {
  scan();
  const g = groups.get(key);
  if (!g) return;
  closeMenu();
  const root = g.root;
  ensureStyle(root);
  const placeholder = document.createComment('mn-menu-home');
  g.container.parentNode.insertBefore(placeholder, g.container.nextSibling);

  const overlay = document.createElement('div');
  overlay.className = 'mn-menu-overlay';
  const panel = document.createElement('div');
  panel.className = 'mn-menu-panel';
  const top = document.createElement('div');
  top.className = 'mn-menu-top';
  const title = document.createElement('div');
  title.className = 'mn-menu-title';
  title.textContent = g.title;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'mn-menu-close';
  close.textContent = 'SCHLIESSEN';
  close.addEventListener('click', closeMenu);
  top.append(title, close);
  panel.append(top, g.header, g.container);
  g.container.style.display = '';
  overlay.append(panel);
  overlay.addEventListener('click', (ev) => { if (ev.target === overlay) closeMenu(); });
  // Overlay im selben Shadow-Root, damit die ESPHome-Stile weiter gelten
  const host = root === document ? document.body : root;
  host.append(overlay);
  open = {g, overlay, placeholder};
}

document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeMenu(); });

function installButtons() {
  // Gleicher Stil und gleiche Spalte wie "TECHNIKERMENUE" / "LETZTEN SCAN ANZEIGEN"
  MENUS.forEach((m) => {
    if (document.getElementById('mn-menu-btn-' + m.key)) return;
    const b = document.createElement('button');
    b.id = 'mn-menu-btn-' + m.key;
    b.type = 'button';
    b.textContent = m.label;
    b.style.cssText = 'padding:10px;margin:4px;border:1px solid #777;border-radius:6px;background:#303030;color:white;cursor:pointer;' +
      'position:fixed;right:16px;bottom:120px;z-index:2147483000;display:none';
    b.addEventListener('click', () => openMenu(m.key));
    document.body.append(b);
  });
}

function ready() {
  installButtons();
  scan();
  // ESPHome baut Gruppen nach und nach auf (Zustaende kommen per Stream)
  setInterval(() => { if (!open) scan(); }, 700);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, {once: true});
else ready();
})();
// ============================================================
// SYSTEM STATUS LOG -> Popup mit allen ESP32-Daten
// Klick auf PRESS bei "SYSTEM STATUS LOG": der ESP32 sammelt die Daten
// (Sys Info 1..7), danach oeffnet sich dieses Fenster.
// ============================================================
(() => {
'use strict';
if (window.__micronovaSysInfo) return;
window.__micronovaSysInfo = true;

const ROW_NAME = 'SYSTEM STATUS LOG';
const PARTS = 7;

function openRoots() {
  const roots = [document];
  const walk = (root) => {
    let els = [];
    try { els = root.querySelectorAll('*'); } catch (_) { return; }
    for (const el of els) if (el.shadowRoot) { roots.push(el.shadowRoot); walk(el.shadowRoot); }
  };
  walk(document);
  return roots;
}

async function readPart(i) {
  const r = await fetch('/text_sensor/' + encodeURIComponent('Sys Info ' + i), {cache: 'no-store', signal: AbortSignal.timeout(4000)});
  if (!r.ok) throw Error('HTTP ' + r.status);
  const d = await r.json();
  return String(d.value ?? d.state ?? '');
}
const seqOf = (t) => { const m = String(t).match(/^SYSTEM #(\d+)/); return m ? Number(m[1]) : -1; };

function ensureModal() {
  let wrap = document.getElementById('micronova-sysinfo-modal');
  if (wrap) return wrap;
  wrap = document.createElement('div');
  wrap.id = 'micronova-sysinfo-modal';
  wrap.style.cssText = 'display:none;position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.74);padding:18px;box-sizing:border-box;overflow:auto';
  const panel = document.createElement('div');
  panel.style.cssText = 'max-width:900px;margin:18px auto;background:#151515;color:#f2f2f2;border:1px solid #555;border-radius:10px;padding:18px;box-sizing:border-box;box-shadow:0 14px 45px rgba(0,0,0,.58);font-family:Arial,sans-serif';
  const title = document.createElement('div');
  title.textContent = 'ESP32 Systeminfo';
  title.style.cssText = 'font-size:21px;font-weight:700;margin-bottom:10px';
  const area = document.createElement('textarea');
  area.id = 'micronova-sysinfo-text';
  area.readOnly = true;
  area.spellcheck = false;
  area.style.cssText = 'display:block;width:100%;min-height:520px;box-sizing:border-box;resize:vertical;background:#080808;color:#e9e9e9;border:1px solid #555;border-radius:6px;padding:12px;font:13px/1.48 monospace;white-space:pre;overflow:auto';
  const status = document.createElement('div');
  status.id = 'micronova-sysinfo-status';
  status.style.cssText = 'min-height:20px;margin-top:8px;font-size:13px;color:#bdbdbd';
  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;margin-top:10px';
  const mk = (label) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'min-height:42px;padding:8px 15px;border:1px solid #686868;border-radius:6px;background:#292929;color:#fff;cursor:pointer;font-size:14px';
    return b;
  };
  const copy = mk('KOPIEREN');
  const close = mk('SCHLIESSEN');
  copy.addEventListener('click', async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(area.value);
      else { area.focus(); area.select(); if (!document.execCommand('copy')) throw 0; area.setSelectionRange(0, 0); }
      status.textContent = 'Systeminfo wurde kopiert.';
    } catch (_) { status.textContent = 'Automatisches Kopieren nicht möglich – Text markieren und manuell kopieren.'; }
  });
  close.addEventListener('click', () => { wrap.style.display = 'none'; });
  wrap.addEventListener('click', (ev) => { if (ev.target === wrap) wrap.style.display = 'none'; });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && wrap.style.display !== 'none') wrap.style.display = 'none'; });
  actions.append(copy, close);
  panel.append(title, area, status, actions);
  wrap.append(panel);
  document.body.append(wrap);
  return wrap;
}

let busy = false;
let lastSeq = -1;   // zuletzt angezeigter Stand
async function showSysInfo(oldSeq) {
  if (busy) return;
  busy = true;
  const wrap = ensureModal();
  const area = wrap.querySelector('#micronova-sysinfo-text');
  const status = wrap.querySelector('#micronova-sysinfo-status');
  area.value = 'Daten werden vom ESP32 gelesen …';
  status.textContent = '';
  wrap.style.display = 'block';
  try {
    // Warten, bis der ESP32 die neuen Daten veroeffentlicht hat
    let first = '';
    for (let t = 0; t < 12; t++) {
      await new Promise((r) => setTimeout(r, 400));
      try { first = await readPart(1); } catch (_) { continue; }
      if (seqOf(first) > oldSeq) break;
    }
    const parts = [first];
    for (let i = 2; i <= PARTS; i++) parts.push(await readPart(i));
    const stamp = new Date().toLocaleString();
    area.value = `ESP32 SYSTEMINFO – ${stamp}\n${'='.repeat(48)}\n\n` +
      parts.filter(Boolean).map((p) => {
        const lines = p.split('\n');
        return `[${lines[0]}]\n` + lines.slice(1).map((l) => '  ' + l).join('\n');
      }).join('\n\n') + '\n';
    area.scrollTop = 0;
    lastSeq = Math.max(lastSeq, seqOf(first));
    if (seqOf(first) <= oldSeq) status.textContent = 'Hinweis: keine neuen Daten erhalten – angezeigt wird der letzte Stand.';
  } catch (e) {
    area.value = 'Systeminfo nicht verfügbar: ' + e.message + '\n(Ist die neue techniker.yaml geflasht?)';
  } finally {
    busy = false;
  }
}

// Klick auf PRESS in der Zeile "SYSTEM STATUS LOG" abfangen (ESPHome-Knopf bleibt aktiv)
function hook() {
  for (const root of openRoots()) {
    let rows = [];
    try { rows = root.querySelectorAll('.entity-row'); } catch (_) { continue; }
    for (const row of rows) {
      if (row.dataset.mnSysinfo) continue;
      const name = row.children[1] ? row.children[1].textContent.trim() : '';
      if (name !== ROW_NAME) continue;
      row.dataset.mnSysinfo = '1';
      row.addEventListener('click', async (ev) => {
        const path = ev.composedPath ? ev.composedPath() : [];
        const onButton = path.some((n) => n && n.tagName && (n.tagName === 'BUTTON' || /PRESS/i.test(n.textContent || '') && n.children && n.children.length === 0));
        if (!onButton) return;
        showSysInfo(lastSeq);
      }, true);
    }
  }
}

function ready() {
  hook();
  setInterval(hook, 1000);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, {once: true});
else ready();
})();
