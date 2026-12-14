<!-- micronova-header:start -->
# 🔥 Micronova Diadema IDRO → Home Assistant

<p>
  <img alt="views" src="https://komarev.com/ghpvc/?username=jeng37-micronova-diadema-idro-to-home-a&label=views&color=0e75b6&style=flat">
  <a href="https://github.com/jeng37/Micronova-Diadema-IDRO-to-Home-Assistant/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/jeng37/Micronova-Diadema-IDRO-to-Home-Assistant?style=social"></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/github/license/jeng37/Micronova-Diadema-IDRO-to-Home-Assistant?color=brightgreen"></a>
  <img alt="ESPHome" src="https://img.shields.io/badge/ESPHome-2026.11-000000?logo=esphome&logoColor=white">
</p>

<a href="https://buymeacoffee.com/jeng37"><img alt="Buy Me a Coffee" src="https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black"></a>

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

1. Copy the contents of `esphome-v14/` to your ESPHome config folder (`/config/esphome/`), including `components/`.
2. Create `devices/micronova-esp32.yaml` from `devices/micronova-esp32.example.yaml` (Wi-Fi, API key, OTA password via `secrets.yaml`).
3. `micronova-esp32.yaml` also includes `wochenplan.yaml` (weekly/power plan). It is **not** part of this upload – add your own or remove the line under `packages:`.
4. Home Assistant backups: copy `micronova_backup_ha.yaml` to `/config/esphome/` and add to `configuration.yaml`:
   ```yaml
   homeassistant:
     packages:
       micronova_backup: !include esphome/micronova_backup_ha.yaml
   ```
   Restart HA, then enable **“Allow the device to perform Home Assistant actions”** in the ESPHome integration options of the device.
5. Compile & flash, open the web UI (`http://<esp-ip>/`), press **🔧 TECHNIKERMENÜ**, run **🔄 Werte aktualisieren**, then create the one-time **ORIGINAL backup**.

## Safety

Writing EEPROM parameters changes how the boiler burns and heats water. Change values in small steps, keep the ORIGINAL backup, and watch fumes temperature and flame afterwards. The display-only functions (alarm reset / Déblocage code 77, factory default code O1, output test) are intentionally **not** remote-controllable. Use at your own risk.

## Credits & references
- [Isno-Open/OpenXtraflame](https://github.com/Isno-Open/OpenXtraflame) – Micronova protocol and Extraflame register research
- [philibertc/micronova_controller](https://github.com/philibertc/micronova_controller), [Jorre05/micronova](https://github.com/Jorre05/micronova) – hardware and ESPHome component base
- Extraflame technical manual 00227596 – technician menu structure

<!-- micronova-v14:end -->
