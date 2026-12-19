#include "micronova_uart2.h"

namespace esphome {
namespace micronova_uart2 {

static const char *const TAG = "micronova_uart2";

bool ForcedUART2::init_uart2_() {
  if (this->initialized_)
    return true;

  uart_config_t cfg{};
  cfg.baud_rate = 1200;
  cfg.data_bits = UART_DATA_8_BITS;
  cfg.parity = UART_PARITY_DISABLE;
  cfg.stop_bits = UART_STOP_BITS_2;
  cfg.flow_ctrl = UART_HW_FLOWCTRL_DISABLE;
  cfg.rx_flow_ctrl_thresh = 0;
  cfg.source_clk = UART_SCLK_DEFAULT;

  esp_err_t err = uart_param_config(PORT, &cfg);
  if (err != ESP_OK) {
    ESP_LOGE(TAG, "uart_param_config(UART2) failed: %d", (int) err);
    return false;
  }

  err = uart_set_pin(
      PORT,
      GPIO_NUM_22,       // TX -> 10k -> 2N2222
      GPIO_NUM_26,       // RX <- divider midpoint
      UART_PIN_NO_CHANGE,
      UART_PIN_NO_CHANGE);
  if (err != ESP_OK) {
    ESP_LOGE(TAG, "uart_set_pin(UART2, TX22, RX26) failed: %d", (int) err);
    return false;
  }

  // External 2N2222 inverts the Micronova TX signal.
  // Only TX is inverted. RX remains normal.
  err = uart_set_line_inverse(PORT, UART_SIGNAL_TXD_INV);
  if (err != ESP_OK) {
    ESP_LOGE(TAG, "uart_set_line_inverse(TX) failed: %d", (int) err);
    return false;
  }

  err = uart_driver_install(PORT, 4096, 0, 0, nullptr, 0);
  if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
    ESP_LOGE(TAG, "uart_driver_install(UART2) failed: %d", (int) err);
    return false;
  }

  uart_flush_input(PORT);

  this->baud_rate_ = 1200;
  this->data_bits_ = 8;
  this->parity_ = uart::UART_CONFIG_PARITY_NONE;
  this->stop_bits_ = 2;
  this->rx_buffer_size_ = 4096;

  this->peek_valid_ = false;
  this->initialized_ = true;

  ESP_LOGI(TAG,
           "FORCED UART2 READY <- 1200 8N2 | TX=GPIO22 inverted | RX=GPIO26");
  return true;
}

bool ForcedUART2::monitor_mode(bool fast) {
  if (!this->initialized_) return false;
  if (uart_wait_tx_done(PORT, pdMS_TO_TICKS(100)) != ESP_OK) return false;
  if (uart_set_baudrate(PORT, fast ? 38400 : 1200) != ESP_OK ||
      uart_set_stop_bits(PORT, fast ? UART_STOP_BITS_1 : UART_STOP_BITS_2) != ESP_OK) {
    uart_set_baudrate(PORT, 1200);
    uart_set_stop_bits(PORT, UART_STOP_BITS_2);
    return false;
  }
  this->peek_valid_ = false;
  uart_flush_input(PORT);
  return true;
}

void ForcedUART2::setup() {
  if (!this->init_uart2_())
    this->mark_failed();
}

void ForcedUART2::dump_config() {
  ESP_LOGCONFIG(TAG, "Micronova Forced UART2:");
  ESP_LOGCONFIG(TAG, "  UART peripheral: UART2");
  ESP_LOGCONFIG(TAG, "  TX: GPIO22, inverted -> 10k -> 2N2222");
  ESP_LOGCONFIG(TAG, "  RX: GPIO26, divider midpoint, normal");
  ESP_LOGCONFIG(TAG, "  Framing: 1200 baud / 8N2");
  ESP_LOGCONFIG(TAG, "  RX buffer: 4096");
}

void ForcedUART2::write_array(const uint8_t *data, size_t len) {
  if (!this->initialized_ && !this->init_uart2_())
    return;

  const int written = uart_write_bytes(PORT, data, len);
  if (written != static_cast<int>(len)) {
    ESP_LOGE(TAG, "uart_write_bytes failed: %d != %u",
             written, (unsigned) len);
  }
}

bool ForcedUART2::read_array(uint8_t *data, size_t len) {
  if (!this->initialized_ && !this->init_uart2_())
    return false;

  size_t pos = 0;

  if (this->peek_valid_ && len > 0) {
    data[pos++] = this->peek_byte_;
    this->peek_valid_ = false;
  }

  if (pos >= len)
    return true;

  const int got = uart_read_bytes(
      PORT, data + pos, len - pos, pdMS_TO_TICKS(20));

  return got == static_cast<int>(len - pos);
}

bool ForcedUART2::peek_byte(uint8_t *data) {
  if (!this->initialized_ && !this->init_uart2_())
    return false;

  if (this->peek_valid_) {
    *data = this->peek_byte_;
    return true;
  }

  uint8_t value = 0;
  const int got = uart_read_bytes(PORT, &value, 1, 0);
  if (got != 1)
    return false;

  this->peek_byte_ = value;
  this->peek_valid_ = true;
  *data = value;
  return true;
}

size_t ForcedUART2::available() {
  if (!this->initialized_ && !this->init_uart2_())
    return 0;

  size_t buffered = 0;
  if (uart_get_buffered_data_len(PORT, &buffered) != ESP_OK)
    return this->peek_valid_ ? 1U : 0U;

  return buffered + (this->peek_valid_ ? 1U : 0U);
}

uart::UARTFlushResult ForcedUART2::flush() {
  if (!this->initialized_ && !this->init_uart2_())
    return uart::UARTFlushResult::UART_FLUSH_RESULT_FAILED;

  const esp_err_t err = uart_wait_tx_done(PORT, pdMS_TO_TICKS(500));

  if (err == ESP_OK)
    return uart::UARTFlushResult::UART_FLUSH_RESULT_SUCCESS;
  if (err == ESP_ERR_TIMEOUT)
    return uart::UARTFlushResult::UART_FLUSH_RESULT_TIMEOUT;
  return uart::UARTFlushResult::UART_FLUSH_RESULT_FAILED;
}

#if defined(USE_ESP8266) || defined(USE_ESP32)
void ForcedUART2::load_settings(bool dump_config) {
  if (dump_config)
    this->dump_config();
}
#endif

}  // namespace micronova_uart2
}  // namespace esphome
