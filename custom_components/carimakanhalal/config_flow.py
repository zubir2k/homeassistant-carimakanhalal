"""Config flow for CariMakanHalal."""
from __future__ import annotations

from typing import Any

import voluptuous as vol

from carimakanhalal import CariMakanHalalClient, CariMakanHalalError
from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import (
    NumberSelector,
    NumberSelectorConfig,
    NumberSelectorMode,
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)
from homeassistant.loader import async_get_integration

from .const import (
    CONF_DEFAULT_QUERY,
    CONF_MAX_RESULTS,
    CONF_RADIUS,
    DEFAULT_MAX_RESULTS,
    DEFAULT_QUERY,
    DEFAULT_RADIUS,
    DOMAIN,
    MAX_MAX_RESULTS,
    MAX_RADIUS,
    MIN_MAX_RESULTS,
    MIN_RADIUS,
    NAME,
    USER_AGENT,
)


def _schema(radius: float, max_results: int, default_query: str) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(CONF_RADIUS, default=radius): NumberSelector(
                NumberSelectorConfig(
                    min=MIN_RADIUS,
                    max=MAX_RADIUS,
                    step=1,
                    unit_of_measurement="km",
                    mode=NumberSelectorMode.SLIDER,
                )
            ),
            vol.Required(CONF_MAX_RESULTS, default=max_results): NumberSelector(
                NumberSelectorConfig(
                    min=MIN_MAX_RESULTS,
                    max=MAX_MAX_RESULTS,
                    step=1,
                    mode=NumberSelectorMode.BOX,
                )
            ),
            vol.Optional(CONF_DEFAULT_QUERY, default=default_query): TextSelector(
                TextSelectorConfig(type=TextSelectorType.TEXT)
            ),
        }
    )


def _clean(user_input: dict[str, Any]) -> dict[str, Any]:
    return {
        CONF_RADIUS: float(user_input[CONF_RADIUS]),
        CONF_MAX_RESULTS: int(user_input[CONF_MAX_RESULTS]),
        CONF_DEFAULT_QUERY: str(user_input.get(CONF_DEFAULT_QUERY) or "").strip(),
    }


async def _async_can_reach(hass: HomeAssistant) -> bool:
    integration = await async_get_integration(hass, DOMAIN)
    client = CariMakanHalalClient(
        session=async_get_clientsession(hass),
        user_agent=USER_AGENT.format(version=integration.version or "0"),
    )
    try:
        revision = await client.get_revision()
        return bool(revision)
    except CariMakanHalalError:
        return False


class CariMakanHalalConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle a config flow for CariMakanHalal."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Handle the initial step."""
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()

        errors: dict[str, str] = {}
        if user_input is not None:
            if await _async_can_reach(self.hass):
                return self.async_create_entry(
                    title=NAME,
                    data={},
                    options=_clean(user_input),
                )
            errors["base"] = "cannot_connect"

        return self.async_show_form(
            step_id="user",
            data_schema=_schema(
                (user_input or {}).get(CONF_RADIUS, DEFAULT_RADIUS),
                (user_input or {}).get(CONF_MAX_RESULTS, DEFAULT_MAX_RESULTS),
                (user_input or {}).get(CONF_DEFAULT_QUERY, DEFAULT_QUERY),
            ),
            errors=errors,
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """Return the options flow."""
        return CariMakanHalalOptionsFlow()


class CariMakanHalalOptionsFlow(OptionsFlow):
    """Handle options flow for CariMakanHalal."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Manage integration options."""
        if user_input is not None:
            return self.async_create_entry(data=_clean(user_input))
        opts = self.config_entry.options
        return self.async_show_form(
            step_id="init",
            data_schema=_schema(
                opts.get(CONF_RADIUS, DEFAULT_RADIUS),
                opts.get(CONF_MAX_RESULTS, DEFAULT_MAX_RESULTS),
                opts.get(CONF_DEFAULT_QUERY, DEFAULT_QUERY),
            ),
        )
