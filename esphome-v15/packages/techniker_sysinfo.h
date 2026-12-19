// ============================================================
// SYSTEMINFO fuer "SYSTEM STATUS LOG" (Micronova-ESP32, ESP-IDF)
// Wird ueber techniker.yaml (esphome: includes:) eingebunden.
// ============================================================
#pragma once

#include <string>
#include <cstdio>
#include <cstring>
#include <cstdlib>

#include "sdkconfig.h"
#include "esp_heap_caps.h"
#include "esp_system.h"
#include "esp_chip_info.h"
#include "esp_flash.h"
#include "esp_wifi.h"
#include "esp_netif.h"
#include "esp_mac.h"
#include "esp_ota_ops.h"
#include "esp_app_desc.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_private/esp_clk.h"

namespace mn_sys {

#ifdef configRUN_TIME_COUNTER_TYPE
typedef configRUN_TIME_COUNTER_TYPE rt_t;
#else
typedef uint32_t rt_t;
#endif

struct LoadState {
  bool valid = false;
  rt_t last_total = 0;
  rt_t last_idle = 0;
  float now = -1.0f;    // letzte 5 s
  float avg1 = -1.0f;   // gleitender Mittelwert ~1 min
  float avg15 = -1.0f;  // gleitender Mittelwert ~15 min
  float peak = 0.0f;    // Hoechstwert seit Start (5-s-Fenster)
};

inline LoadState &load() {
  static LoadState s;
  return s;
}

// Alle 5 s aufrufen. Auslastung = 1 - Leerlaufzeit / Gesamtzeit (alle Kerne).
inline void sample() {
#if defined(CONFIG_FREERTOS_GENERATE_RUN_TIME_STATS) && defined(CONFIG_FREERTOS_USE_TRACE_FACILITY)
  UBaseType_t n = uxTaskGetNumberOfTasks();
  TaskStatus_t *arr = (TaskStatus_t *) malloc(sizeof(TaskStatus_t) * (n + 4));
  if (arr == nullptr) return;
  rt_t total = 0;
  n = uxTaskGetSystemState(arr, n + 4, &total);
  rt_t idle = 0;
  for (UBaseType_t i = 0; i < n; i++) {
    if (strncmp(arr[i].pcTaskName, "IDLE", 4) == 0) idle += arr[i].ulRunTimeCounter;
  }
  free(arr);

  LoadState &s = load();
  if (s.valid) {
    const rt_t dt = total - s.last_total;
    const rt_t di = idle - s.last_idle;
    const float cores = (float) portNUM_PROCESSORS;
    if (dt > 0) {
      float busy = 100.0f * (1.0f - (float) di / ((float) dt * cores));
      if (busy < 0.0f) busy = 0.0f;
      if (busy > 100.0f) busy = 100.0f;
      s.now = busy;
      s.avg1 = (s.avg1 < 0.0f) ? busy : s.avg1 + (busy - s.avg1) * (5.0f / 60.0f);
      s.avg15 = (s.avg15 < 0.0f) ? busy : s.avg15 + (busy - s.avg15) * (5.0f / 900.0f);
      if (busy > s.peak) s.peak = busy;
    }
  }
  s.last_total = total;
  s.last_idle = idle;
  s.valid = true;
#endif
}

inline const char *reset_reason_text() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON: return "Einschalten (Power-on)";
    case ESP_RST_EXT: return "Externer Reset-Pin";
    case ESP_RST_SW: return "Software-Neustart";
    case ESP_RST_PANIC: return "Absturz (Panic)";
    case ESP_RST_INT_WDT: return "Interrupt-Watchdog";
    case ESP_RST_TASK_WDT: return "Task-Watchdog";
    case ESP_RST_WDT: return "Watchdog";
    case ESP_RST_DEEPSLEEP: return "Deep-Sleep";
    case ESP_RST_BROWNOUT: return "Unterspannung (Brownout)";
    case ESP_RST_SDIO: return "SDIO";
    default: return "unbekannt";
  }
}

inline std::string fmt_bytes(size_t b) {
  char buf[32];
  if (b >= 1024u * 1024u) snprintf(buf, sizeof(buf), "%.2f MB", b / 1048576.0);
  else snprintf(buf, sizeof(buf), "%.1f kB", b / 1024.0);
  return buf;
}

inline std::string fmt_uptime(uint32_t s) {
  char buf[48];
  snprintf(buf, sizeof(buf), "%ud %02uh %02um %02us",
           (unsigned) (s / 86400), (unsigned) ((s / 3600) % 24), (unsigned) ((s / 60) % 60), (unsigned) (s % 60));
  return buf;
}

inline std::string clip(const std::string &s) {
  // Home Assistant erlaubt max. 255 Zeichen pro Zustand
  return s.size() <= 250 ? s : s.substr(0, 247) + "...";
}

inline std::string section_cpu() {
  esp_chip_info_t ci;
  esp_chip_info(&ci);
  char buf[256];
  const LoadState &l = load();
  const char *model = ci.model == CHIP_ESP32 ? "ESP32" : "ESP32-Variante";
  if (l.now >= 0.0f) {
    snprintf(buf, sizeof(buf),
             "CPU\nChip: %s Rev %d.%d, %d Kern(e), %d MHz\nAuslastung jetzt: %.1f %%\nMittel 1 min: %.1f %%\nMittel 15 min: %.1f %%\nSpitze seit Start: %.1f %%\nTasks: %u",
             model, ci.revision / 100, ci.revision % 100, ci.cores, esp_clk_cpu_freq() / 1000000,
             l.now, l.avg1, l.avg15, l.peak, (unsigned) uxTaskGetNumberOfTasks());
  } else {
    snprintf(buf, sizeof(buf), "CPU\nChip: %s Rev %d.%d, %d Kern(e), %d MHz\nAuslastung: Messung startet (5 s)\nTasks: %u",
             model, ci.revision / 100, ci.revision % 100, ci.cores, esp_clk_cpu_freq() / 1000000,
             (unsigned) uxTaskGetNumberOfTasks());
  }
  return clip(buf);
}

inline std::string section_ram() {
  const size_t total = heap_caps_get_total_size(MALLOC_CAP_INTERNAL);
  const size_t free_now = heap_caps_get_free_size(MALLOC_CAP_INTERNAL);
  const size_t min_free = heap_caps_get_minimum_free_size(MALLOC_CAP_INTERNAL);
  const size_t largest = heap_caps_get_largest_free_block(MALLOC_CAP_INTERNAL);
  const size_t psram = heap_caps_get_total_size(MALLOC_CAP_SPIRAM);
  const float used = total ? 100.0f * (float) (total - free_now) / (float) total : 0.0f;
  const float peak = total ? 100.0f * (float) (total - min_free) / (float) total : 0.0f;
  std::string s = "RAM\nGesamt: " + fmt_bytes(total) +
                  "\nFrei: " + fmt_bytes(free_now) +
                  "\nBelegt: " + std::to_string((int) (used + 0.5f)) + " %" +
                  "\nHoechste Belegung: " + std::to_string((int) (peak + 0.5f)) + " % (min. frei " + fmt_bytes(min_free) + ")" +
                  "\nGroesster freier Block: " + fmt_bytes(largest) +
                  "\nPSRAM: " + (psram ? fmt_bytes(psram) : std::string("keins"));
  return clip(s);
}

inline std::string section_flash() {
  uint32_t flash = 0;
  esp_flash_get_size(nullptr, &flash);
  const esp_partition_t *run = esp_ota_get_running_partition();
  const esp_app_desc_t *app = esp_app_get_description();
  std::string s = "FLASH / FIRMWARE\nFlash: " + fmt_bytes(flash);
  if (run) s += std::string("\nLaufende Partition: ") + run->label + " (" + fmt_bytes(run->size) + ")";
  if (app) s += std::string("\nESP-IDF: ") + app->idf_ver;
  s += std::string("\nGebaut: ") + __DATE__ + " " + __TIME__;
  return clip(s);
}

inline std::string section_wifi() {
  wifi_ap_record_t ap;
  memset(&ap, 0, sizeof(ap));
  std::string s = "WLAN\n";
  if (esp_wifi_sta_get_ap_info(&ap) == ESP_OK) {
    int q = 2 * (ap.rssi + 100);
    if (q < 0) q = 0;
    if (q > 100) q = 100;
    char buf[200];
    snprintf(buf, sizeof(buf), "Status: VERBUNDEN\nSSID: %s\nBSSID: %02X:%02X:%02X:%02X:%02X:%02X\nKanal: %d\nSignal: %d dBm (%d %%)",
             (const char *) ap.ssid, ap.bssid[0], ap.bssid[1], ap.bssid[2], ap.bssid[3], ap.bssid[4], ap.bssid[5],
             ap.primary, ap.rssi, q);
    s += buf;
  } else {
    s += "Status: NICHT VERBUNDEN";
  }
  return clip(s);
}

inline std::string section_net() {
  std::string s = "NETZWERK\n";
  esp_netif_t *nif = esp_netif_get_handle_from_ifkey("WIFI_STA_DEF");
  char buf[220];
  if (nif) {
    esp_netif_ip_info_t ip;
    memset(&ip, 0, sizeof(ip));
    esp_netif_get_ip_info(nif, &ip);
    esp_netif_dns_info_t dns;
    memset(&dns, 0, sizeof(dns));
    esp_netif_get_dns_info(nif, ESP_NETIF_DNS_MAIN, &dns);
    const char *host = nullptr;
    esp_netif_get_hostname(nif, &host);
    snprintf(buf, sizeof(buf), "IP: " IPSTR "\nMaske: " IPSTR "\nGateway: " IPSTR "\nDNS: " IPSTR "\nHostname: %s\n",
             IP2STR(&ip.ip), IP2STR(&ip.netmask), IP2STR(&ip.gw), IP2STR(&dns.ip.u_addr.ip4), host ? host : "-");
    s += buf;
  }
  uint8_t mac[6] = {0};
  esp_read_mac(mac, ESP_MAC_WIFI_STA);
  snprintf(buf, sizeof(buf), "MAC: %02X:%02X:%02X:%02X:%02X:%02X", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
  s += buf;
  return clip(s);
}

}  // namespace mn_sys
