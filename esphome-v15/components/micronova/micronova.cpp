#include "micronova.h"
#include "esphome/core/log.h"

namespace esphome {
namespace micronova {

void MicroNova::setup() {
  if (this->enable_rx_pin_ != nullptr) {
    this->enable_rx_pin_->setup();
    this->enable_rx_pin_->pin_mode(gpio::FLAG_OUTPUT);
    this->enable_rx_pin_->digital_write(false);
  }
  this->current_transmission_.request_transmission_time = millis();
  this->current_transmission_.memory_location = 0;
  this->current_transmission_.memory_address = 0;
  this->current_transmission_.data = 0;
  this->current_transmission_.echo_length = 0;
  for (auto &b : this->current_transmission_.echo_data) b = 0;
  this->current_transmission_.is_write = false;
  this->current_transmission_.reply_pending = false;
  this->current_transmission_.initiating_listener = nullptr;
}

void MicroNova::dump_config() {
  ESP_LOGCONFIG(TAG, "MicroNova:");
  if (this->enable_rx_pin_ != nullptr) {
    LOG_PIN("  Enable RX Pin: ", this->enable_rx_pin_);
  }
  ESP_LOGCONFIG(TAG, "  Serial reply delay: %d ms", this->serial_reply_delay_);
  ESP_LOGCONFIG(TAG, "  Serial reply timeout: %d ms", this->serial_reply_timeout_);
  ESP_LOGCONFIG(TAG, "  Discard TX echo: %s", YESNO(this->discard_tx_echo_));

  for (auto &mv_sensor : this->micronova_listeners_) {
    mv_sensor->dump_config();
    ESP_LOGCONFIG(TAG, "    sensor location:%02X, address:%02X", mv_sensor->get_memory_location(),
                  mv_sensor->get_memory_address());
  }
}

void MicroNova::update() {
  ESP_LOGD(TAG, "Schedule sensor update");
  for (auto &mv_listener : this->micronova_listeners_) {
    mv_listener->set_needs_update(true);
  }
}

void MicroNova::loop() {
  // Wait non-blocking for a complete 2-byte reply. The old implementation
  // called read_array() after a fixed delay even when zero bytes were present,
  // causing a UART timeout followed by a misleading [00,00] checksum error.
  if (this->current_transmission_.reply_pending) {
    const uint32_t elapsed = millis() - this->current_transmission_.request_transmission_time;

    // Keep the original minimum reply delay for compatibility with older boards.
    if (elapsed < this->serial_reply_delay_) {
      return;
    }

    const size_t rx_available = this->available();
    const size_t required_bytes = (size_t) this->current_transmission_.echo_length + 2U;
    if (rx_available >= required_bytes) {
      int stove_reply_value = this->read_stove_reply();
      if (this->current_transmission_.initiating_listener != nullptr) {
        this->current_transmission_.initiating_listener->process_value_from_stove(stove_reply_value);
        this->current_transmission_.initiating_listener = nullptr;
      }
      this->current_transmission_.reply_pending = false;
      return;
    }

    if (elapsed >= this->serial_reply_timeout_) {
      if (this->current_transmission_.is_write) {
        ESP_LOGE("micronova_io",
                 "WRITE RESULT <- TIMEOUT: loc=0x%02X addr=0x%02X data=0x%02X",
                 this->current_transmission_.memory_location,
                 this->current_transmission_.memory_address,
                 this->current_transmission_.data);
      }

      ESP_LOGE(TAG,
               "UART reply timeout from [0x%02X:0x%02X] after %u ms; received %u/%u byte(s) (echo=%u + reply=2)",
               this->current_transmission_.memory_location,
               this->current_transmission_.memory_address,
               (unsigned) elapsed,
               (unsigned) rx_available,
               (unsigned) required_bytes,
               (unsigned) this->current_transmission_.echo_length);

      // Discard partial/late bytes so they cannot corrupt the next request.
      // Summarize instead of logging every byte individually.
      uint8_t byte = 0;
      size_t discarded_partial = 0;

      while (this->available()) {
        if (!this->read_byte(&byte)) {
          break;
        }
        discarded_partial++;

        if (discarded_partial >= 512) {
          break;
        }
      }

      if (discarded_partial > 0) {
        ESP_LOGD(TAG, "Discarded %u partial/late RX byte(s) after timeout",
                 (unsigned) discarded_partial);
      }

      this->reply_pending_mutex_.unlock();
      if (this->current_transmission_.initiating_listener != nullptr) {
        this->current_transmission_.initiating_listener->process_value_from_stove(-1);
        this->current_transmission_.initiating_listener = nullptr;
      }
      this->current_transmission_.reply_pending = false;
      return;
    }

    // Still waiting for the replacement board to answer.
    return;
  }

  // No reply pending. Writes have priority, then one sensor read per loop.
  if (this->write_request_queue_.size() > 0) {
    this->write_address(this->write_request_queue_.front());
    this->write_request_queue_.pop_front();
  } else {
    for (auto &mv_listener : this->micronova_listeners_) {
      if (mv_listener->get_needs_update()) {
        mv_listener->set_needs_update(false);
        this->current_transmission_.initiating_listener = mv_listener;
        mv_listener->request_value_from_stove();
        return;
      }
    }
  }
}
void MicroNova::request_address(uint8_t location, uint8_t address, MicroNovaSensorListener *listener) {
  uint8_t write_data[2] = {0, 0};
  uint8_t trash_rx;

  if (this->reply_pending_mutex_.try_lock()) {
    // Clear stale RX bytes before starting a new transaction.
    //
    // On the ESP32-CAM a burst of boot/noise/stale bytes can be waiting
    // in the hardware UART before the first real Micronova request.
    // Logging every byte at WARN caused a large log burst and could make
    // this component exceed ESPHome's recommended loop time.
    //
    // Drain quickly and emit only one DEBUG summary.
    size_t discarded_rx = 0;
    uint8_t first_discarded = 0;
    uint8_t last_discarded = 0;

    while (this->available()) {
      if (!this->read_byte(&trash_rx)) {
        break;
      }

      if (discarded_rx == 0) {
        first_discarded = trash_rx;
      }
      last_discarded = trash_rx;
      discarded_rx++;

      // Safety bound so a corrupt/noisy bus cannot monopolize loop().
      if (discarded_rx >= 512) {
        break;
      }
    }

    if (discarded_rx > 0) {
      ESP_LOGD(TAG,
               "Cleared %u stale RX byte(s) before request; first=0x%02X last=0x%02X",
               (unsigned) discarded_rx, first_discarded, last_discarded);
    }

    write_data[0] = location;
    write_data[1] = address;
    ESP_LOGV(TAG, "Request from stove [%02X,%02X]", write_data[0], write_data[1]);

    this->enable_rx_pin_->digital_write(true);
    this->write_array(write_data, 2);
    this->flush();
    this->enable_rx_pin_->digital_write(false);

    this->current_transmission_.request_transmission_time = millis();
    this->current_transmission_.memory_location = location;
    this->current_transmission_.memory_address = address;
    this->current_transmission_.data = 0;
    this->current_transmission_.echo_length = this->discard_tx_echo_ ? 2 : 0;
    this->current_transmission_.echo_data[0] = write_data[0];
    this->current_transmission_.echo_data[1] = write_data[1];
    this->current_transmission_.echo_data[2] = 0;
    this->current_transmission_.echo_data[3] = 0;
    this->current_transmission_.is_write = false;
    this->current_transmission_.reply_pending = true;
    this->current_transmission_.initiating_listener = listener;
  } else {
    ESP_LOGE(TAG, "Reply is pending, skipping read request");
  }
}

int MicroNova::read_stove_reply() {
  uint8_t reply_data[2] = {0, 0};
  uint8_t checksum = 0;

  // On the ESP32-CAM interface RX is connected to the same Micronova DATA bus
  // that TX drives through the 2N2222. Therefore the UART sees its own request
  // first (local bus echo), followed by the stove's real two-byte reply.
  // Consume and validate the known echo before decoding the stove reply.
  for (uint8_t i = 0; i < this->current_transmission_.echo_length; i++) {
    uint8_t echo_byte = 0;
    if (!this->read_byte(&echo_byte)) {
      this->reply_pending_mutex_.unlock();
      ESP_LOGE(TAG, "UART echo read failed at byte %u/%u", (unsigned) (i + 1),
               (unsigned) this->current_transmission_.echo_length);
      return -1;
    }

    if (echo_byte != this->current_transmission_.echo_data[i]) {
      ESP_LOGW(TAG,
               "UART echo mismatch at byte %u: expected 0x%02X, got 0x%02X",
               (unsigned) i, this->current_transmission_.echo_data[i], echo_byte);
    } else {
      ESP_LOGVV(TAG, "Discarded TX echo byte %u: 0x%02X", (unsigned) i, echo_byte);
    }
  }

  if (!this->read_array(reply_data, 2)) {
    this->reply_pending_mutex_.unlock();
    ESP_LOGE(TAG, "UART read failed after TX echo was discarded");
    return -1;
  }

  this->reply_pending_mutex_.unlock();

  if (this->current_transmission_.is_write) {
    ESP_LOGI("micronova_io",
             "RX WRITE <- loc=0x%02X addr=0x%02X request_data=0x%02X reply=[0x%02X 0x%02X]",
             this->current_transmission_.memory_location,
             this->current_transmission_.memory_address,
             this->current_transmission_.data,
             reply_data[0], reply_data[1]);
  } else {
    ESP_LOGV(TAG, "Reply from stove [%02X,%02X]", reply_data[0], reply_data[1]);
  }

  checksum = ((uint16_t) this->current_transmission_.memory_location +
              (uint16_t) this->current_transmission_.memory_address + (uint16_t) reply_data[1]) &
             0xFF;
  if (reply_data[0] != checksum) {
    ESP_LOGE(TAG, "Checksum mismatch! From [0x%02X:0x%02X] received [0x%02X,0x%02X]. Expected 0x%02X, got 0x%02X",
             this->current_transmission_.memory_location, this->current_transmission_.memory_address, reply_data[0],
             reply_data[1], checksum, reply_data[0]);
    if (this->current_transmission_.is_write) {
      ESP_LOGE("micronova_io",
               "WRITE RESULT <- FEHLER: Checksum ungueltig");
    }
    return -1;
  }

  if (this->current_transmission_.is_write) {
    ESP_LOGI("micronova_io",
             "WRITE RESULT <- OK: Reply-Checksum gueltig, return_data=0x%02X (%u)",
             reply_data[1], (unsigned) reply_data[1]);
  }

  return ((int) reply_data[1]);
}

void MicroNova::queue_write_request(uint8_t location, uint8_t address, uint8_t data)
{
  MicroNovaSerialTransmission t;

  t.request_transmission_time = 0;
  t.memory_location = location;
  t.memory_address = address;
  t.data = data;
  t.echo_length = 0;
  for (auto &b : t.echo_data) b = 0;
  t.is_write = true;
  t.reply_pending = false;
  t.initiating_listener = nullptr;

  this->write_request_queue_.push_back(t);
}

void MicroNova::write_address(MicroNovaSerialTransmission write_request) {
  uint8_t write_data[4] = {0, 0, 0, 0};
  uint16_t checksum = 0;

  if (this->reply_pending_mutex_.try_lock()) {
    write_data[0] = write_request.memory_location;
    write_data[1] = write_request.memory_address;
    write_data[2] = write_request.data;

    checksum = ((uint16_t) write_data[0] + (uint16_t) write_data[1] + (uint16_t) write_data[2]) & 0xFF;
    write_data[3] = checksum;

    ESP_LOGI("micronova_io",
             "TX WRITE -> loc=0x%02X addr=0x%02X data=0x%02X checksum=0x%02X bytes=[%02X %02X %02X %02X]",
             write_data[0], write_data[1], write_data[2], write_data[3],
             write_data[0], write_data[1], write_data[2], write_data[3]);

    this->enable_rx_pin_->digital_write(true);
    this->write_array(write_data, 4);
    this->flush();
    this->enable_rx_pin_->digital_write(false);

    this->current_transmission_.request_transmission_time = millis();
    this->current_transmission_.memory_location = write_request.memory_location;
    this->current_transmission_.memory_address = write_request.memory_address;
    this->current_transmission_.data = write_request.data;
    this->current_transmission_.echo_length = this->discard_tx_echo_ ? 4 : 0;
    this->current_transmission_.echo_data[0] = write_data[0];
    this->current_transmission_.echo_data[1] = write_data[1];
    this->current_transmission_.echo_data[2] = write_data[2];
    this->current_transmission_.echo_data[3] = write_data[3];
    this->current_transmission_.is_write = true;
    this->current_transmission_.reply_pending = true;
    this->current_transmission_.initiating_listener = nullptr;
  } else {
    ESP_LOGE(TAG, "Reply is pending, skipping write");
  }
}

}  // namespace micronova
}  // namespace esphome
