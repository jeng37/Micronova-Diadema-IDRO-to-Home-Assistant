#pragma once

#include <cstddef>
#include <cstdint>

#include "esphome/core/component.h"
#include "esphome/core/log.h"
#include "esphome/components/uart/uart_component.h"

#include "driver/uart.h"
#include "driver/gpio.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

namespace esphome {
namespace micronova_uart2 {

class ForcedUART2 : public Component, public uart::UARTComponent {
 public:
  bool monitor_mode(bool fast);
  void setup() override;
  void dump_config() override;

  float get_setup_priority() const override { return setup_priority::BUS; }

  void write_array(const uint8_t *data, size_t len) override;
  bool peek_byte(uint8_t *data) override;
  bool read_array(uint8_t *data, size_t len) override;
  size_t available() override;
  uart::UARTFlushResult flush() override;

#if defined(USE_ESP8266) || defined(USE_ESP32)
  void load_settings(bool dump_config) override;
#endif

 protected:
  void check_logger_conflict() override {}

  static constexpr uart_port_t PORT = UART_NUM_2;

  bool initialized_{false};
  bool peek_valid_{false};
  uint8_t peek_byte_{0};

  bool init_uart2_();
};

}  // namespace micronova_uart2
}  // namespace esphome
