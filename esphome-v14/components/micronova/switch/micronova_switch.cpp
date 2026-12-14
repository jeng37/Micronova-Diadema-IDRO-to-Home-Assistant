#include "micronova_switch.h"

namespace esphome {
namespace micronova {

void MicroNovaSwitch::write_state(bool state) {
  switch (this->get_function()) {
    case MicroNovaFunctions::STOVE_FUNCTION_SWITCH:
      ESP_LOGI("ui_action",
               "SWITCH Stove on-off -> Benutzer fordert %s; aktueller Stove-State=%d",
               state ? "ON" : "OFF",
               this->micronova_->get_current_stove_state());

      if (state) {
        // Only send power-on when current state is Off
        if (this->micronova_->get_current_stove_state() == 0) {
          ESP_LOGI("ui_action",
                   "SWITCH Stove ON -> queue WRITE loc=0x%02X addr=0x%02X data=0x%02X",
                   this->memory_location_, this->memory_address_, this->memory_data_on_);
          this->micronova_->queue_write_request(this->memory_location_, this->memory_address_, this->memory_data_on_);
          this->publish_state(true);
        } else {
          ESP_LOGW("ui_action",
                   "SWITCH Stove ON -> BLOCKIERT, ungueltiger Stove-State=%d; kein UART-Write",
                   this->micronova_->get_current_stove_state());
        }
      } else {
        // don't send power-off when status is Off or Final cleaning
        if (this->micronova_->get_current_stove_state() != 0 &&
            this->micronova_->get_current_stove_state() != 6) {
          ESP_LOGI("ui_action",
                   "SWITCH Stove OFF -> queue WRITE loc=0x%02X addr=0x%02X data=0x%02X",
                   this->memory_location_, this->memory_address_, this->memory_data_off_);
          this->micronova_->queue_write_request(this->memory_location_, this->memory_address_, this->memory_data_off_);
          this->publish_state(false);
        } else {
          ESP_LOGW("ui_action",
                   "SWITCH Stove OFF -> BLOCKIERT, Stove-State=%d; kein UART-Write",
                   this->micronova_->get_current_stove_state());
        }
      }

      this->micronova_->update();
      break;

    default:
      break;
  }
}

}  // namespace micronova
}  // namespace esphome
