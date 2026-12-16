# Änderungen 16.12.2026

## 1. Modulations-Erkennung korrigiert (Hauptfix)

**Problem:** Die Weboberfläche zeigte „Modulation", während das Originaldisplay
noch „TRAVAILLE" (Working) anzeigte. Die bisherige Bedingung war nur
`Wasser ≥ Soll`.

**Ursache (16.12. ermittelt):** Der Ofen geht in MODULATION, indem er die
Leistung von der eingestellten Stufe auf **Minimum** drosselt, sobald die
Wassertemperatur den Sollwert erreicht. Steht die Leistung bereits auf
**Stufe 1**, läuft er schon auf Minimum und kann nicht weiter drosseln – das
Display bleibt „TRAVAILLE", obwohl Wasser über Soll liegt.

**Neue Regel:**

```
MODULATION = Wasser ≥ Soll  UND  eingestellte Leistungsstufe ≥ 2
```

**Belege (gleiche Temperaturen, nur Leistungsstufe verändert):**

| Leistungsstufe | Wasser | Soll | Display      |
|---------------:|-------:|-----:|--------------|
| 1              | 66,5   | 65   | TRAVAILLE    |
| 3              | 66     | 65   | MODULATION   |

**Warum kein einzelnes Status-Register?** Drei RAM-Scans (ein TRAVAILLE, zwei
MODULATION) zeigen, dass die naheliegenden Flag-Register nicht reproduzierbar
sind:

| Register | TRAVAILLE | MODUL #1 | MODUL #2 | Bewertung            |
|----------|----------:|---------:|---------:|----------------------|
| 0x45     | 0         | 1        | 0        | wackelt              |
| 0x23     | 2         | 4        | 0        | wackelt              |
| 0x8A     | 1         | 0        | 1        | wackelt              |
| 0xA2     | 0         | 1        | 1        | session-übergreifend widersprüchlich (06.12. MOD = 0) |

Nur die eingestellte Leistungsstufe (EEPROM 0x85) ist in allen
MODULATION-Fällen stabil (= 3). Daher die leistungsbasierte, physikalisch
begründete Regel statt eines geratenen Registers.

**Geänderte Dateien:**
- `wochenplan.yaml` (V5.0): Modulations-Bedingung im Status-Lambda erweitert;
  Versions-Header fortgeschrieben. Hysterese 2 °C und 6 s-Entprellung
  unverändert.
- `micronova-esp32.yaml`: Sensor „Stove power level" (EEPROM 0x85) erhält
  `id: stove_power_live`, damit das Status-Lambda die Stufe live lesen kann.

**Getestet 16.12.:** Stufe 3 / Wasser ≥ Soll → Modulation; Stufe 1 / Wasser
über Soll → Working (wie Display); Soll über Wasser → Working.

## 2. Technikermenü: getrennte RAM-/EEPROM-Scans

Im Abschnitt „Registerscan" zwei neue Buttons:
- **RAM 0x00 scannen** – nur RAM (256 Werte, ~30 s)
- **EEPROM 0x20 scannen** – nur EEPROM (256 Werte, ~30 s)

Sie starten den vorhandenen Nur-Lesen-Scanner bereichsweise (kein zweiter
UART-Zugriff, dieselben Sperren wie „SCAN STARTEN"). Das Ergebnis erscheint
im bekannten Copy/Paste-Feld bzw. -Popup.

**Geänderte Datei:** `scanner-popup-v8-techniker.js` (`startScan` um `RAM`
erweitert, Fertig-Erkennung für RAM-only, zwei Buttons im Registerscan).

## 3. Technikermenü: „Original zurückspielen" einklappbar

Die lange Liste aller vom Original abweichenden EEPROM-Adressen steckt jetzt
in einem einklappbaren `<details>` (standardmäßig zu). Kopf, Beschreibung und
der „Alles zurückspielen"-Button bleiben sichtbar.

**Geänderte Datei:** `scanner-popup-v8-techniker.js`

## 4. „Water pressure"-Entity entfernt

Der Diadema IDRO hat keinen elektronischen Drucksensor (das Display zeigt
keinen Druck). Das Standardregister `RAM 0x3C` war in allen Scans `0` → die
Anzeige blieb bei „0,0 bar" und das Register verursachte wiederholte
`0x3C`-Lesetimeouts im Debug-Log. Die Entity wurde entfernt.

**Geänderte Datei:** `micronova-esp32.yaml`

> Hinweis: `techniker_sysinfo.h` (von `techniker.yaml` via `includes`
> eingebunden) wird nun im Repo mitgeführt.

---

### Zusammenfassung geänderter / ergänzter Dateien
- `wochenplan.yaml` (Modulation V5.0)
- `micronova-esp32.yaml` (stove_power_live id, water_pressure entfernt)
- `scanner-popup-v8-techniker.js` (Scan-Buttons, einklappbare Liste)
- `techniker_sysinfo.h` (nun im Repo)
- `techniker.yaml` (unverändert, zur Vollständigkeit)

Keine Zugangsdaten, IPs oder personenbezogenen Daten in den geänderten
Dateien (WLAN/API/OTA liegen in separaten Secrets).
