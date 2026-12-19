# Hex Address Translation — Extraflame Diadema IDRO

Register map as mapped in **this project** (Micronova board, confirmed at the
original display where marked). Inspired by the format of
[edenhaus/esphome-extraflame](https://github.com/edenhaus/esphome-extraflame/blob/main/docs/hex%20address%20translation.md).

> ⚠️ Addresses differ from model to model. **✅ = am Display bestätigt /
> confirmed at display**, **⚠️ = zugeordnet, noch nicht geprüft / mapped,
> not yet verified**. `x` = raw byte value.

Protocol: 1200 baud 8N2 · Read RAM `0x00` / EEPROM `0x20` · Write RAM `0x80` /
EEPROM `0xA0` · checksum = (location + address + value) & 0xFF.

---

## RAM (location 0x00) — live values

| Address | Formula | Unit | Description | Ex. value (dec) |
|---|---|---|---|---|
| `0x01` | x/2 | °C | ✅ Water temperature / Wassertemperatur | 66 |
| `0x1A` | x | — | ⚠️ Live-diagnosis candidate | 0 |
| `0x1D` | x | — | ⚠️ Live-diagnosis candidate | 5 |
| `0x21` | x | — | ✅ Stove status (see Custom formats) | 4 |
| `0x2E` | x | — | ⚠️ Live-diagnosis candidate | 0 |
| `0x33` | x | — | ⚠️ Alarm code (OX candidate), 0 = no alarm | 0 |
| `0x34` | x | — | ⚠️ Real power 1–16 (OX candidate) | 3 |
| `0x37` | x*10+240 | rpm | ✅ Fan speed / Lüfter | 2150 |
| `0x45` | x | — | ⚠️ Live-diagnosis candidate | 0 |
| `0x5A` | x | °C | ✅ Fumes temperature / Abgastemperatur | 95 |
| `0xB2` | x | °C | ✅ Live water setpoint / Live-Sollwert | 65 |
| `0xC5` | x | — | ⚠️ Live-diagnosis candidate | 0 |
| `0x3C` | x | bar | ❌ Water pressure — always 0 (no sensor on this board) | 0 |

RAM write (`0x80`): `0xE8` = 0x85 → ON/OFF key toggle · `0x64`/`0x65`/`0x66` =
running clock day/hour/minute (binary, only these).

Rejected as modulation flags (wobble / inconsistent): `0x23`, `0x32`, `0x8A`,
`0xA2`, `0xC3`. `0x8D–0x9C` is **not** ASCII display text.

---

## EEPROM (location 0x20) — parameters

| Address | Formula | Unit | Description | Ex. value (dec) |
|---|---|---|---|---|
| `0x00` | 4x | — | ✅ PG00 (300 = raw 75) | 75 |
| `0x01` | x*0.025 | s | ✅ PG01 Auger ignition / Schnecke Zündung | 20 |
| `0x02` | x*0.025 | s | ⚠️ PG02 Auger / Schnecke | 24 |
| `0x03` | x*0.025 | s | ⚠️ PG03 Auger pellet P1 | 21 |
| `0x04` | x*0.025 | s | ⚠️ PG04 Auger pellet P5 | 81 |
| `0x05` | x*10 | rpm | ⚠️ PG05 Draft ignition ON / Saugzug Zündung | 140 |
| `0x06` | x*10 | rpm | ⚠️ PG06 | 175 |
| `0x07` | x*10 | rpm | ⚠️ PG07 Draft P1 / Saugzug P1 | 95 |
| `0x08` | x*10 | rpm | ⚠️ PG08 Draft P5 / Saugzug P5 | 190 |
| `0x09` | x | — | ⚠️ PG09 | 20 |
| `0x0A` | x | — | ⚠️ PG10 | 24 |
| `0x0B` | x | — | ⚠️ PG11 | 28 |
| `0x0C` | x | °C | ✅ PG12 / H2O setpoint (= H2O, range 65–80) | 68 |
| `0x0D` | x | — | ⚠️ PG13 | 62 |
| `0x0E` | x | — | ⚠️ PG14 Delta T OFF | 50 |
| `0x0F` | x | — | ⚠️ PG15 Delta T ON | 70 |
| `0x29` | x | on/off | ⚠️ PE00 Draft encoder / Encoder Saugzug | 1 |
| `0x2A` | x | on/off | ⚠️ PE01 Flow meter / Durchflussmesser | 1 |
| `0x2B` | x | on/off | ⚠️ PE02 Igniter / Zündkerze | 1 |
| `0x2C` | x | on/off | ⚠️ PE03 Serial port — **locked** (would kill the bus) | 1 |
| `0x2F` | x | on/off | ⚠️ PA00 (valve config, Code 77) | 1 |
| `0x36` | 5x-45 | % | ✅ PI00 Pellet correction P1-5 (0 % = raw 9) | 9 |
| `0x37` | 5x-45 | % | ⚠️ PI01 Draft correction P1-5 | 9 |
| `0x38` | 5x-45 | % | ⚠️ PI02 Flow correction / Durchfluss-Korrektur | 9 |
| `0x85` | x | — | ✅ PWR Power level / Leistungsstufe (1–5) | 1 |
| `0x8E` | x | s | ✅ PP00 Time / Zeit (display 10 s) | 10 |
| `0x9F` | x | — | ✅ PH00 Water-temp limit? / Wassertemp.-Grenze (75–85) | 80 |
| `0xB8` | x | — | ✅ Weekly schedule master switch (HABILITER CHRONO) | — |
| `0xB9 - 0xBC` | x | — | ✅ Weekly program 1–4 enabled | — |
| `0x4D + n*10` | — | — | ✅ Weekly program n=0..3 (P1=0x4D … P4=0x6B), 9 bytes each; time 0–143 = 00:00–23:50, 0x90 = OFF | — |
| `0xD0 - 0xD9` | MSB*256+LSB | h | 📖 Hours per level P1–P5 (read only, OX, unverified) | — |
| `0xEA - 0xEB` | MSB*256+LSB | h | 📖 Total hours (read only) | 1354 |
| `0xEE - 0xEF` | MSB*256+LSB | — | 📖 Ignitions / Allumage (read only) | 164 |
| `0xF8` | x | — | ✅ Clock weekday 1–7 | — |
| `0xF9` | BCD | — | ✅ Clock hour (BCD) | — |
| `0xFA` | BCD | — | ✅ Clock minute (BCD) | — |

Not mapped yet / noch keine Adresse: **PF00–PF20** (factory), **PC00–PC03**
(ducted fan 2), **PH01–PH09**, **PP01–PP09**, **PA01–PA04**.

---

## Custom formats

**Stove status (RAM `0x21`):**
`0` Off · `1` Start · `2` Pellet loading · `3` Ignition · `4` Working
(**also Modulation**) · `5` Brazier cleaning · `6` Final cleaning ·
`7` H-OFF / Standby · `8–10` Alarm.

**Modulation** (no own value): `RAM 0x21 == 4` **and** water **>** setpoint (strictly
above) **and** power level (`0x85`) ≥ 2. At water = setpoint it stays "Working";
at level 1 the stove is already at minimum → "Working".

**BCD** (clock `0x20:F9/FA`): decimal = (byte>>4)*10 + (byte&0x0F).

**Weekly schedule time byte:** `0–143` = 00:00–23:50 in 10-minute steps;
`144 (0x90)` = OFF.

**Counters** (`0xD0–0xEF`): 16-bit, value = high_byte*256 + low_byte.
Counter/clock ranges `0xD0–0xEF` and `0xF8–0xFD` are never restored on
"reset to original".

---

_Sources: this project (ESPHome + technician-menu mapping, code A0, manual
00227596), [OpenXtraflame](https://github.com/Isno-Open/OpenXtraflame),
[edenhaus/esphome-extraflame](https://github.com/edenhaus/esphome-extraflame)._
