import esphome.codegen as cg
import esphome.config_validation as cv
from esphome.components import uart

CODEOWNERS = ["@local"]
AUTO_LOAD = ["uart"]

micronova_uart2_ns = cg.esphome_ns.namespace("micronova_uart2")

ForcedUART2 = micronova_uart2_ns.class_(
    "ForcedUART2",
    cg.Component,
    uart.UARTComponent,
)

CONFIG_SCHEMA = cv.Schema(
    {
        cv.GenerateID(): cv.declare_id(ForcedUART2),
    }
).extend(cv.COMPONENT_SCHEMA)


async def to_code(config):
    var = cg.new_Pvariable(config["id"])
    await cg.register_component(var, config)
