#include "micronova_button.h"

namespace esphome {
namespace micronova {

void MicroNovaButton::press_action() {
  switch (this->get_function()) {
    case MicroNovaFunctions::STOVE_FUNCTION_CUSTOM:
      ESP_LOGI("ui_action",
               "BUTTON Custom button gedrueckt -> queue WRITE loc=0x%02X addr=0x%02X data=0x%02X",
               this->memory_location_, this->memory_address_, this->memory_data_);
      this->micronova_->queue_write_request(this->memory_location_, this->memory_address_, this->memory_data_);
      break;
    default:
      break;
  }
  this->micronova_->update();
}

}  // namespace micronova
}  // namespace esphome
