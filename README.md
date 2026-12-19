<!-- micronova-header:start -->
# 🔥 Micronova Diadema IDRO → Home Assistant

<p align="center">
  <img src="docs/Diadema_IDRO.png" alt="Extraflame / La Nordica Diadema IDRO" width="420">
</p>

<p>
  <img alt="views" src="https://komarev.com/ghpvc/?username=jeng37-micronova-diadema-idro-to-home-a&label=views&color=0e75b6&style=flat">
  <a href="https://github.com/jeng37/Micronova-Diadema-IDRO-to-Home-Assistant/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/jeng37/Micronova-Diadema-IDRO-to-Home-Assistant?style=social"></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/github/license/jeng37/Micronova-Diadema-IDRO-to-Home-Assistant?color=brightgreen"></a>
  <img alt="ESPHome" src="https://img.shields.io/badge/ESPHome-2026.11-000000?logo=esphome&logoColor=white">
</p>

<a href="https://buymeacoffee.com/jeng37"><img alt="Buy Me a Coffee" src="https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black"></a>

**Extraflame · La Nordica-Extraflame · Micronova · Diadema IDRO · hydro pellet stove / boiler · ESP32 · ESPHome · Home Assistant · Tasmota · Sonoff THR316D** – local control without cloud, also adaptable to other Extraflame / Micronova water-carrying stoves.

☕ Gefällt dir das Projekt? Ein Kaffee hilft beim Weiterentwickeln. · Like this project? A coffee helps keep it going.
<!-- micronova-header:end -->

Diadema IDRO / Total Control app / uncloud to Home Assistant

"uncloud" La Nordica Extraflame Diadema IDRO / NAVEL 2.0 Wifi Modul to Home Assistant.

What has happened so far.

I can still record when something is sent to the stove.
It's just that my programming knowledge is outdated (rusty).
Well, here's what I've found out so far.


Total Control
https://totalcontrol.extraflame.it
or the new one i found in this log,
http://wifi.extraflame.it

I opened the wifi adapter (white label).
And found 3 pins on the ESP32.

<img src="ESP32_Pins.jpg" data-canonical-src="https://github.com/jeng37/Total-Control-app-to-HA/blob/main/ESP32_Pins.jpg"  width="800" height="800" />

GND is drawn, just need to find rx and tx.
So in my case now (Blue = GND, Orange = RX, Yellow = TX)
You need a 3.3v usb2uart.
Note (green is not connected)

<img src="ESP32_Usb2UART.jpg" data-canonical-src="https://github.com/jeng37/Total-Control-app-to-HA/blob/main/ESP32_Usb2UART.jpg" width="800" height="800" />

<img src="ESP32_Pin_Def.jpg" data-canonical-src="https://github.com/jeng37/Total-Control-app-to-HA/blob/main/ESP32_Pin_Def.jpg" width="800" height="800" />

Then connect with putty, serial port of usb2uart, baud rate 115200.

I was very surprised that it is an esp32 wroom and there is a partition with spiffs.

[extraflame.txt](https://github.com/jeng37/Total-Control-app-to-HA/blob/main/extraflame.txt)


Unfortunately I can't make a backup of the esp. I always get the error message
A fatal error occurred: Failed to connect to ESP32: No serial data received.

esptool -p COM7 -b 115200 read_flash 0 0x400000 flash.bin

Instructions [here](https://jmswrnr.com/blog/hacking-a-smart-home-device#dumping-flash)

 
Then based on[
philibertc
Philibert Cheminot ](https://github.com/philibertc/micronova_controller)
i created the controller.
https://github.com/philibertc/micronova_controller/wiki/How-to-build-it

after that,
i got the software from [
Jorre05
Joris S ](https://github.com/Jorre05/micronova)
and installed it on a Wemos d1 mini.
changed some variables and it´s running.

[Diadema_IDRO](https://github.com/jeng37/Total-Control-app-to-HA/blob/main/Diadema_IDRO.txt) read write locations.
   
   
My Stove model is "Extraflame Diadema IDRO"

<img src="Diadema_IDRO.jpg"  Home Assistant data-canonical-src="https://github.com/jeng37/Total-Control-app-to-HA/blob/main/Diadema_IDRO.jpg" width="800" height="400" />

<br>News:
<br>Added a pellet level sensor.</br>

<br>Hardware components:
<br>Wemos D1 Mini and HC-SR04 ultrasonic sensor.
<br>HC-SR04: 
         <br>Vcc to wemos 5v
         <br>Trig to wemos pin D4
         <br>Echo to wemos pin D3
         <br>Gnd to wemos Gnd

<br>Reed sensor: A magnetic switch that closes when a magnet approaches and opens when it moves away.
LED: A simple LED controlled via a GPIO pin of the ESP8266/ESP32.
Resistor: A 220-330 ohm resistor in series with the LED to limit the current.
ESP8266/ESP32: A microcontroller powered by ESPHome.
Wiring:
Reed sensor:

A reed sensor pin to GND.
The other pin to a digital GPIO pin of the ESP (e.g. GPIO14) and at the same time to 3.3V via a pull-up resistor (approx. 10k Ohm).
LED:

Anode (longer pin) of the LED to a GPIO pin of the ESP (e.g. GPIO5) via a 220-330 ohm resistor.
Cathode (shorter pin) of the LED to GND.

Code:
<pre><code>
esphome:
  name: pelletlevel
  friendly_name: PelletLevel

esp8266:
  board: d1_mini

# Enable logging


logger:

# Enable Home Assistant API
api:
  encryption:
    key: "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"

ota:
  - platform: esphome
    password: "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"

wifi:
  ssid: !secret wifi_ssid
  password: !secret wifi_password
  manual_ip:
    static_ip: 192.x.x.x
    gateway: 192.x.x.x
    subnet: 255.x.x.x
    dns1: 192.x.x.x  

  # Enable fallback hotspot (captive portal) in case wifi connection fails
  ap:
    ssid: "Pelletslevel Fallback Hotspot"
    password: "xxxxxxxxxxxxx"

captive_portal:

sensor:
  - platform: ultrasonic
    trigger_pin: D4
    echo_pin: D3
  
    name: "pellet level in percent"
    update_interval: 30s
# Optional variables:
   
    icon: "mdi:sack-percent"
    accuracy_decimals: 0      
    filters:
    # Calculates in %
    # Replace 0.46 by the height of hopper. From the sensor to the bottom.
    # I used this website to know how I should multiply my values :https://www.skillsyouneed.com/num/percent-change.html 
    - lambda: return (0.67-x)*(100/0.67);
    unit_of_measurement: "%"
         
# Reed switch configuration
binary_sensor:
  - platform: gpio
    pin: GPIO14
    name: "Reed Sensor"
    device_class: door
    on_press:
      then:
        - switch.turn_on: led_switch
        - lambda: |-
            if (id(led_switch).state) {
              ESP_LOGD("Reed Sensor", "LED is ON");
            } else {
              ESP_LOGD("Reed Sensor", "LED is OFF");
            }
    on_release:
      then:
        - switch.turn_off: led_switch
        - lambda: |-
            if (id(led_switch).state) {
              ESP_LOGD("Reed Sensor", "LED is ON");
            } else {
              ESP_LOGD("Reed Sensor", "LED is OFF");
            }
# LED configuration
switch:
  - platform: gpio
    pin: GPIO5
    id: led_switch
    name: "LED"


</code></pre>

<!-- micronova-v14:start -->

---

# 🚀 Big Update v14 → ESP32 + ESPHome

**Technician menu · EEPROM backups · Diagnostics**

Local, cloud-free control and diagnostics for the **Extraflame / La Nordica Diadema IDRO** pellet boiler (Micronova board) with an **ESP32** and **ESPHome**, including a full **technician menu in the web UI** (read + write), EEPROM backups in Home Assistant and a system info dialog.

![ESPHome web UI](docs/web-ui.png)

### Home Assistant – ESPHome web UI with live debug log

![ESPHome web UI with live debug log](docs/web-ui-log.png)

### Home Assistant example

![Home Assistant – pellet boiler dashboard](docs/ha-pelletofen.png)

![Home Assistant – buffer tank dashboard](docs/ha-puffer.png)

> **New in v14** – everything lives in [`esphome-v14/`](esphome-v14/). The original first version (Wemos D1 mini, `micronova/`, `micronova.yaml`) described above is unchanged.

## Features

### Live values & control (main page)
- Water temperature, H2O setpoint, power level, fumes temperature, fan RPM, water pressure
- **Live stove status** read 1:1 from RAM `0x21` with colour badge (Working, Off, Ignition, Cleaning, Alarm …)
- Room temperature from a selectable Home Assistant sensor
- Stove on/off, power level and H2O setpoint control
- Pellet level with a **VL53L0X laser** (calibrated curve, 3-sample median bursts, auto rescan / hot-plug recovery)

### Menu buttons (groups moved off the main page)
`OFENSTATUS LOG` · `TAG / UHRZEIT` (stove clock read/write) · `WOCHENPLAN` · `LEISTUNGSPLAN` · `TECHNIK INTERN` · `TECHNIKERMENÜ` · `LETZTEN SCAN ANZEIGEN` – each opens a dark pop-up with the original ESPHome controls.

### Technician menu (🔧 TECHNIKERMENÜ)
- **Read** any RAM/EEPROM byte live, full 512-register scan, EEPROM-only refresh (~30 s) – also while the stove is running
- **Write** EEPROM parameters (like the original display, also during operation), with safeguards:
  - write-enable switch on the ESP32 (auto-off after 10 min), EEPROM backup required
  - value range per parameter, typed confirmation for factory/combustion parameters
  - “expected old value” check, **read-back verification** after every write, journal with undo
  - RAM writes are blocked; `PE03` (serial port) is blocked so the ESP32 can never cut its own bus
- Full menu structure from the Extraflame technical manual (code **A0**): PG, PF, PI, PC, PE, PA plus the IDRO-only menus PH and PP
- Every parameter shows its value like the display (`ON/OFF`, `0,500 s`, `1400 U/min`, `%` …) and **✓ ORIGINAL / ✎ VERÄNDERT** with one-click “Original”
- **Mapping assistant**: change one value on the display → rescan → the changed EEPROM address is shown → assign it
- Decoding of OpenXtraflame candidates: alarm code, hour counters, ignitions, chrono slots, clock bytes
- Firmware version finder and complete RAM+EEPROM dump (TXT + JSON)

### Backups
- **ESP32 flash**: EEPROM image survives reboots and is updated after every scan/read/write
- **Home Assistant** (`/config/esphome/micronova_backup/`):
  - `Diadema_ORIGINAL_EEPROM.txt/.hex` – created **once**, read-only, never overwritten
  - `Diadema_AKTUELL_EEPROM.txt/.hex` – updated automatically after changes, loaded again after a restart
  - `verlauf/` – timestamped copy of every change
- **“Alles auf Original zurückspielen”**: restores every changed EEPROM byte to the original (read before, verify after)
- Automatic backup download to the PC after each scan

### Diagnostics
- **SYSTEM STATUS LOG** → pop-up with copy button: uptime, reset reason, CPU load (now / 1 min / 15 min / peak, FreeRTOS run-time stats), RAM usage %, flash/partition, ESP-IDF version, Wi-Fi (SSID, BSSID, channel, RSSI), IP/mask/gateway/DNS/MAC, stove & module status
- Register scanner (read-only), UART live diagnostics, heartbeat log, ClearLOG button

## Works with other Extraflame / Micronova hydro stoves

This project was built and tested on an **Extraflame (La Nordica-Extraflame) Diadema IDRO**, but it uses the standard **Micronova serial protocol**. It also works with **other Extraflame water-carrying (hydro / IDRO) pellet stoves and boilers with a Micronova board** – and in general with other Micronova-based stoves – **as long as the register addresses are adapted**.

The addresses differ from model to model. Example: on the Diadema IDRO the H2O setpoint is EEPROM `0x0C` and the power level `0x85`, while the register table of Extraflame's Black Label Wi-Fi module lists `0x31` and `0x45` for its IDRO stove type ([OpenXtraflame](https://github.com/Isno-Open/OpenXtraflame/blob/main/docs/REGISTRES.md)).

How to adapt it to your stove:
1. Flash the ESP32 and open **🔧 TECHNIKERMENÜ** → run a full scan (read-only).
2. Compare values with your display (water temperature, setpoint, power level, status).
3. Use the **mapping assistant**: change one parameter on the stove display, rescan, assign the changed EEPROM address.
4. Adjust `memory_location` / `memory_address` of the sensors and numbers in `micronova-esp32.yaml`.
5. Create the **ORIGINAL backup** before writing anything.

Pull requests with register maps of other models are welcome.

## Confirmed register map (Diadema IDRO)

| Item | Location | Address | Conversion | Status |
|---|---|---|---|---|
| Stove status | RAM | `0x21` | 0 Off, 1 Start, 2 Pellet loading, 3 Ignition, 4 Working, 5 Brazier cleaning, 6 Final cleaning, 7 Standby, 8–10 Alarm | confirmed |
| Water temperature | RAM | `0x01` | ÷ 2 °C | confirmed |
| Fumes temperature | RAM | `0x5A` | °C | confirmed |
| Fan RPM | RAM | `0x37` | × 10 + 240 | confirmed |
| H2O setpoint (= PG12) | EEPROM | `0x0C` | °C | confirmed (PG12 assignment derived) |
| Power level | EEPROM | `0x85` | 1–5 | confirmed |
| Clock day / hour / minute | EEPROM | `0xF8` / `0xF9` / `0xFA` | 1–7 / BCD / BCD | confirmed |
| PG00 | EEPROM | `0x00` | × 4 | confirmed on display |
| PG01 auger ignition | EEPROM | `0x01` | × 0.025 s | confirmed on display |
| PG02 … PG15 | EEPROM | `0x02` … `0x0F` | in order | derived |
| PI00 pellet correction | EEPROM | `0x36` | × 5 − 45 % | confirmed on display |
| PE00 … / PA00 | EEPROM | `0x29` … / `0x2F` | 1 = ON, 0 = OFF | derived (ON→OFF test) |
| PH00 | EEPROM | `0x9F` | × 1 | confirmed on display |
| PP00 | EEPROM | `0x8E` | seconds | confirmed on display |

Protocol: 1200 baud 8N2, read `0x00` (RAM) / `0x20` (EEPROM), write `0x80` (RAM) / `0xA0` (EEPROM), checksum = (location + address + value) & 0xFF.

## ⚙️ Modulation & H-OFF

**🇩🇪** Nähert sich die Wassertemperatur dem Sollwert, beginnt der Kessel zu **modulieren** und erreicht automatisch die **minimale Leistungsstufe**. Überschreitet die Temperatur den Sollwert, schaltet er automatisch ab und meldet **H-OFF**; er startet automatisch wieder, sobald die Temperatur unter den Sollwert sinkt.

**🇬🇧** As the water temperature approaches the setpoint, the boiler starts to **modulate** and automatically reaches the **minimum power level**. When the temperature exceeds the setpoint it switches off automatically and reports **H-OFF**; it restarts automatically once the temperature drops below the setpoint.

| Condition / Bedingung | Display |
|---|---|
| `RAM 0x21 = 4` + water ≥ setpoint + power level (`0x85`) ≥ 2 | **MODULATION** |
| `RAM 0x21 = 4` + level 1 / Stufe 1 (minimum) | **Working** |
| `RAM 0x21 = 7` | **H-OFF / Standby** |

`0x21 = 4` covers both *Working* and *Modulation* (no separate value). At minimum level the stove cannot modulate further, so the display shows "Working" again. **H-OFF** only triggers at **setpoint + Delta T OFF** (likely PG14 / EEPROM `0x0E`) — which is why water 66 °C / setpoint 65 °C still showed MODULATION rather than H-OFF. · `0x21 = 4` gilt für *Working* **und** *Modulation*; auf Minimalstufe steht wieder „Working", und H-OFF kommt erst bei **Soll + Delta T OFF**.

## Hardware (ESP32 Wemos D1 mini)

```
Micronova DATA -> 100k -> MIDPOINT -> GPIO26 (RX)
                              |
                             220k -> GND
GPIO22 (TX) -> 10k -> 2N2222 base, collector -> Micronova DATA, emitter -> GND
VL53L0X: VIN 3V3, GND, SDA GPIO19, SCL GPIO23 (50 kHz)
```
TX is inverted by the transistor; the ESP32 sees its own TX echo (`discard_tx_echo: true`).

![Wiring diagram ESP32 ↔ Micronova + VL53L0X](docs/wiring.png)

## Installation

**Directory layout / Verzeichnis-Aufbau** — in `/config/esphome/` only the two device YAMLs stay in the root; everything else lives in `packages/`:

```
/config/esphome/
├── micronova-esp32.yaml        (stove) · js_include: packages/scanner-popup-v8-techniker.js
├── ladepumpe.yaml              (ESP8266, LDR pump detection)
├── secrets.yaml
├── components/                 (micronova, micronova_uart2)
└── packages/
    ├── micronova.yaml · wochenplan.yaml · techniker.yaml · techniker_sysinfo.h · system-logging.yaml
    └── scanner-popup-v8-techniker.js · ladepumpe-status*.js

/config/packages/               ← Home-Assistant packages (NOT esphome!)
└── micronova_backup_ha.yaml · puffer_pumpe_helper.yaml
```

1. Copy `esphome-v14/` into `/config/esphome/` (keeps the layout above). Create `secrets.yaml` from `secrets.yaml.example` (Wi-Fi, OTA, MQTT …).
2. Flash `micronova-esp32.yaml` (stove) **and** `ladepumpe.yaml` (ESP8266 LDR) in ESPHome.
3. THR316D: paste `puffer-thr316d/tasmota_console_setup.txt` into the Tasmota console.
4. Home Assistant: import the dashboard `homeassistant/dashboards/heizungs-steuerung.yaml` and helpers `homeassistant/puffer_pumpe_helper.yaml` (an HA package → `/config/packages/`).
5. Buderus (optional): set up [dewenni/ESP_Buderus_KM271](https://github.com/dewenni/ESP_Buderus_KM271) separately.

### 💾 EEPROM backups (Home Assistant) · EEPROM-Backups

**🇬🇧** `micronova_backup_ha.yaml` is a **Home Assistant package** (`shell_command` + `command_line`), **not** an ESPHome package. It stores the stove EEPROM to `/config/esphome/micronova_backup/` and feeds it back to the ESP on boot.
1. Copy `homeassistant/packages/micronova_backup_ha.yaml` to **`/config/packages/`** (the HA packages folder — **not** `/config/esphome/`, or HA will not find it). With `homeassistant: packages: !include_dir_named packages` it loads automatically; otherwise add `micronova_backup: !include packages/micronova_backup_ha.yaml`. **Restart HA.** Check it loaded: *Developer Tools → Actions* → `shell_command.micronova_backup_speichern` must appear.
2. In **Settings → Devices & Services → ESPHome → (your Micronova ESP32) → Configure**, enable **“Allow the device to perform Home Assistant actions”**.
3. Web UI → **🔧 TECHNIKERMENÜ** → **🔄 Werte aktualisieren**, then **“AKTUELL jetzt in HA sichern”**. This creates `/config/esphome/micronova_backup/` — the folder appears on the **first backup**, not on restart. `AKTUELL` then saves automatically after every change (plus history).
4. One-time **ORIGINAL**: click **“ORIGINAL-Backup erstellen”**. If the ESP already holds one (message *“ORIGINAL exists”*), click **“Original-Datei herunterladen”** instead, convert it to a 512-char `Diadema_ORIGINAL_EEPROM.hex`, place it in `/config/esphome/micronova_backup/` and `chmod 444` it. On a full re-flash the ESP restores the original from this file.

**🇩🇪** `micronova_backup_ha.yaml` ist ein **Home-Assistant-Package** (`shell_command` + `command_line`), **kein** ESPHome-Package. Es sichert das Ofen-EEPROM nach `/config/esphome/micronova_backup/` und spielt es dem ESP beim Booten wieder ein.
1. `homeassistant/packages/micronova_backup_ha.yaml` nach **`/config/packages/`** kopieren (HA-Package-Ordner — **nicht** `/config/esphome/`, sonst findet HA es nicht). Mit `homeassistant: packages: !include_dir_named packages` lädt es automatisch; sonst `micronova_backup: !include packages/micronova_backup_ha.yaml` ergänzen. **HA neu starten.** Kontrolle: *Entwicklerwerkzeuge → Aktionen* → `shell_command.micronova_backup_speichern` muss erscheinen.
2. In **Einstellungen → Geräte & Dienste → ESPHome → (dein Micronova-ESP32) → Konfigurieren** „**Dem Gerät erlauben, Home-Assistant-Aktionen auszuführen**“ aktivieren.
3. Web-UI → **🔧 TECHNIKERMENÜ** → **🔄 Werte aktualisieren**, dann **„AKTUELL jetzt in HA sichern“**. Dabei entsteht `/config/esphome/micronova_backup/` — der Ordner kommt beim **ersten Backup**, nicht beim Neustart. `AKTUELL` sichert danach nach jeder Änderung automatisch (plus Verlauf).
4. Einmalig **ORIGINAL**: **„ORIGINAL-Backup erstellen“**. Hat der ESP schon eins (Meldung *„ORIGINAL existiert bereits“*), stattdessen **„Original-Datei herunterladen“**, in eine 512-Zeichen-`Diadema_ORIGINAL_EEPROM.hex` wandeln, nach `/config/esphome/micronova_backup/` legen und `chmod 444`. Bei einem kompletten Neu-Flash stellt der ESP das Original daraus wieder her.

## Safety

Writing EEPROM parameters changes how the boiler burns and heats water. Change values in small steps, keep the ORIGINAL backup, and watch fumes temperature and flame afterwards. The display-only functions (alarm reset / Déblocage code 77, factory default code O1, output test) are intentionally **not** remote-controllable. Use at your own risk.

## Credits & references
- [Isno-Open/OpenXtraflame](https://github.com/Isno-Open/OpenXtraflame) – Micronova protocol and Extraflame register research
- [philibertc/micronova_controller](https://github.com/philibertc/micronova_controller), [Jorre05/micronova](https://github.com/Jorre05/micronova) – hardware and ESPHome component base
- Extraflame technical manual 00227596 – technician menu structure

<!-- micronova-v14:end -->

<!-- micronova-puffer:start -->

---

# 🛢️ Buffer tank control → Sonoff THR316D + Tasmota + Home Assistant

**2 × 850 l buffer tanks · buffer charging pump · 2-buffer hysteresis · thresholds live from Home Assistant**

> [!WARNING]
> ## ⚠️ Requires the conversion to a Sonoff THR316D (Tasmota)
> **The complete buffer and pump control only works with a Sonoff THR316D flashed with Tasmota.**
> Without this conversion none of the following is available: Tasmota rule, thresholds from Home Assistant, automatic/manual mode, threshold check and the buffer dashboard.

The buffer charging pump is switched by a **Sonoff THR316D** running **Tasmota**. One DS18B20 probe per buffer measures the temperature; a Tasmota rule switches the pump with a hysteresis over **both** buffers. Home Assistant sets the thresholds, switches between automatic and manual mode and checks every 5 minutes that Tasmota really uses the configured values.

### Upgrade: 20 cm stainless steel immersion sleeves
Both buffers were upgraded to **20 cm long stainless steel immersion sleeves** (one per buffer). The probe sits deeper in the water than in a short sleeve, so the buffer temperature is measured more reliably. After refilling, both buffers read 65.9 °C and 65.6 °C – the two probes agree closely. Push each probe fully into its sleeve; heat-conductive paste improves the reading.

![Wiring THR316D, pump and DS18B20 probes](docs/puffer-wiring.png)

### Parts
| Part | Notes |
|---|---|
| Sonoff THR316D (TH Elite 16 A) | flashed with Tasmota 16.x (`tasmota32` build for THR316D) |
| 2 × DS18B20 waterproof probe | on the RJ9 jack, wired in parallel (1-Wire bus) |
| RJ9 (4P4C) plug or Sonoff RL560 cable + junction box | to connect two probes to the one sensor jack |
| 2 × stainless steel immersion sleeve, 20 cm | one per buffer |
| Buffer charging pump, 230 V | switched by the THR316D relay (L Out) |

### Wiring
- **230 V** (qualified electrician only!): mains **L → L In**, **L Out → pump L**, **N → N → pump N**. The THR316D has **no PE terminal** – run PE directly to the pump via a terminal.
- **Probes** on the RJ9 jack (pin numbers of the 4P4C plug):

| RJ9 pin | THR316D | DS18B20 wire |
|---|---|---|
| 1 | 3.3 V (GPIO27) | red (VDD) |
| 2 | data (GPIO25) | yellow / white (DQ) |
| 3 | not connected | – |
| 4 | GND | black (GND) |

The pull-up resistor is already on the THR316D board. Both probes are connected in parallel (red–red, yellow–yellow, black–black).

### Tasmota setup
All console commands with comments: [`puffer-thr316d/tasmota_console_setup.txt`](puffer-thr316d/tasmota_console_setup.txt)

```
Topic Puffer-Thermostat
TelePeriod 10
PowerOnState 0
Mem1 68
Mem2 60
Rule2 ON Tele-DS18B20-1#Temperature DO Var2 %value% ENDON ON Tele-DS18B20-2#Temperature DO IF ((%value%>=MEM1) OR (VAR2>=MEM1)) Power1 1 ELSEIF ((%value%<=MEM2) AND (VAR2<=MEM2)) Power1 0 ENDIF ENDON
Rule2 1
```

![Pump logic](docs/puffer-logic.png)

| Condition | Pump |
|---|---|
| Buffer 1 **or** buffer 2 ≥ Mem1 (switch-on temperature) | **ON** |
| Buffer 1 **and** buffer 2 ≤ Mem2 (switch-off temperature) | **OFF** |
| in between | keeps its state |

> **Probe names:** Tasmota numbers the probes `DS18B20-1` / `DS18B20-2` by their sensor ID, not by cable or tank. In this installation buffer 1 is `DS18B20-2` and buffer 2 is `DS18B20-1`. Check yours with `Status 8` (warm one probe by hand). Do not set `DS18Alias` names – the rule uses the default names.
>
> `Rule1` and `Rule3` are not used and stay **OFF**. `PowerOnState 0` keeps the pump off after a power failure until the next reading (max. 10 s).

### Home Assistant
Package with helpers and automations: [`puffer-thr316d/homeassistant_pufferpumpe.yaml`](puffer-thr316d/homeassistant_pufferpumpe.yaml)

| Function | How |
|---|---|
| Switch-on / switch-off temperature | sliders `input_number.pufferpumpe_einschalt_temperatur` / `_ausschalt_temperatur` → MQTT `cmnd/Puffer-Thermostat/Mem1` / `Mem2` (only if OFF < ON) |
| Automatic / manual | `input_boolean.pufferpumpe_automatik` → `Rule2 1` / `Rule2 0`; in manual mode the pump is switched by hand |
| Threshold check | every 5 min `cmnd/Puffer-Thermostat/Mem`; persistent notification if Tasmota and HA differ |
| Temperatures | Tasmota integration: `sensor.puffer_thermostat_ds18b20_1_temperature`, `_2_temperature` |

![Home Assistant – buffer dashboard](docs/ha-puffer.png)

![Home Assistant – buffer control and pump regulation](docs/ha-puffer-regelung.png)

> The THR316D only charges the buffers. It does **not** replace the boiler's own safety devices (overheat protection, safety valve, pump overrun of the boiler).
<!-- micronova-puffer:end -->

<!-- micronova-heatsources:start -->

---

# 🏠 Zwei Wärmequellen, ein Haus · Two heat sources, one house
### Öl (Buderus) + Pellet, geregelt über die Puffer · oil (Buderus) + pellet, orchestrated by the buffers

**🇩🇪 Deutsch**

Diese Anlage heizt das **ganze Haus – Heizkörper und Warmwasser – aus zwei unabhängigen Wärmequellen**, mit den **zwei 850-l-Pufferspeichern** als Drehscheibe:

1. **Buderus Logamatic 2107 Ölheizung** – der vorhandene Ölkessel. Seine Live-Werte (Kessel-/Vorlauf-/Rücklauftemperatur, Brennerstatus, Warmwasser, Außentemperatur, Fehlerflags …) kommen über die großartige **[dewenni / ESP_Buderus_KM271](https://github.com/dewenni/ESP_Buderus_KM271)**-Firmware nach Home Assistant: ein ESP32 an der **KM271**-Schnittstelle der Logamatic, per MQTT (mit HA-Discovery) und eigenem Web-UI.
2. **Micronova Diadema IDRO Pelletkessel** (dieses Projekt) – lädt die beiden Puffer.

Der **Sonoff THR316D** (Pufferpumpen-Steuerung, siehe Puffer-Abschnitt oben) bringt beide Systeme **automatisch** zusammen – Pellet hat Vorrang, Öl ist die Reserve:

**Automatische Umschaltung**
- **Puffer heiß (≥ Sollwert):** Der Pelletkessel hat die Puffer geladen. Der **Buderus-Ölbrenner geht automatisch AUS**, und die **Puffer heizen das ganze Haus und das Warmwasser** allein – es wird kein Öl verbrannt.
- **Puffer unter Sollwert + Heizbedarf ODER Behälter leer (keine Pellets mehr):** Sobald die Puffer den Bedarf nicht mehr decken **oder** der Pelletbehälter leer ist, **übernimmt der Ölbrenner automatisch** wieder.

Keine manuelle Umschaltung nötig: Die THR316D-Logik zusammen mit den Live-Buderus-Werten aus KM271 entscheidet jederzeit, welche Quelle das Haus heizt.

**🇬🇧 English**

This installation heats the **whole house – radiators and domestic hot water – from two independent heat sources**, with the **two 850 l buffer tanks** as the hub:

1. **Buderus Logamatic 2107 oil heating** – the existing oil boiler. Its live values (boiler / flow / return temperature, burner state, hot-water, outdoor temperature, error flags …) are read into Home Assistant with the excellent **[dewenni / ESP_Buderus_KM271](https://github.com/dewenni/ESP_Buderus_KM271)** firmware: an ESP32 on the Logamatic **KM271** serial interface, publishing over MQTT (with Home Assistant discovery) and a built-in web UI.
2. **Micronova Diadema IDRO pellet boiler** (this project) – charges the two buffer tanks.

The **Sonoff THR316D** buffer-pump controller makes the two systems cooperate **automatically** – pellet heat has priority, oil is the fallback:

**Automatic changeover**
- **Buffers hot (≥ set point):** the pellet boiler has charged the buffers. The **Buderus oil burner switches OFF automatically**, and the **buffers heat the whole house and the domestic hot water** on their own – no oil is burned.
- **Buffers below set point + heat demand, OR hopper empty (no pellets left):** as soon as the buffers can no longer cover the demand **or** the pellet hopper is empty, the **oil burner automatically takes over** again.

No manual switching is needed: the THR316D buffer logic together with the live Buderus values from KM271 decide which source heats the house at any moment.

![ESP_Buderus_KM271 Web-UI – live Buderus-Logamatic-Werte · live Buderus Logamatic values (© dewenni, MIT)](https://github.com/dewenni/ESP_Buderus_KM271/raw/main/Doc/weubui_dash.png)

> **Credit / Quelle:** Die Buderus-Seite ist **nicht** Teil dieses Repos · the Buderus side is **not** part of this repository. Sie nutzt **[dewenni / ESP_Buderus_KM271](https://github.com/dewenni/ESP_Buderus_KM271)** (MIT-Lizenz; Basis-Kommunikationscode von · base communication code by **Michael Mayer**). Das Bild stammt aus diesem Projekt · the screenshot is from that project. Dieses Repo nutzt nur die HA-Werte für die Umschalt-Logik · this repo only consumes those Home Assistant values for the changeover logic.

<!-- micronova-heatsources:end -->
