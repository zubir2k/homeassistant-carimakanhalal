"""WebSocket API for CariMakanHalal Lovelace card."""
from __future__ import annotations

import voluptuous as vol

from carimakanhalal import CariMakanHalalError
from homeassistant.components import websocket_api
from homeassistant.const import ATTR_LATITUDE, ATTR_LONGITUDE
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN
from .coordinator import CariMakanHalalCoordinator, listing_to_dict

_REGISTERED_KEY = f"{DOMAIN}_ws_registered"


@callback
def async_register_websocket(hass: HomeAssistant) -> None:
    """Register CariMakanHalal WebSocket commands once per HA instance."""
    if hass.data.get(_REGISTERED_KEY):
        return
    websocket_api.async_register_command(hass, ws_search)
    websocket_api.async_register_command(hass, ws_location)
    hass.data[_REGISTERED_KEY] = True


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/search",
        vol.Required("query"): str,
        vol.Optional("entity_id", default="zone.home"): str,
        vol.Optional("limit", default=10): vol.All(int, vol.Range(min=1, max=25)),
    }
)
@websocket_api.async_response
async def ws_search(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict,
) -> None:
    """Handle live search from the CariMakanHalal Lovelace card."""
    entries = hass.config_entries.async_entries(DOMAIN)
    if not entries:
        connection.send_error(msg["id"], "not_loaded", "CariMakanHalal is not loaded.")
        return

    coordinator: CariMakanHalalCoordinator = entries[0].runtime_data
    query = str(msg["query"]).strip()
    if not query:
        connection.send_result(msg["id"], {"total_matches": 0, "results": []})
        return

    lat: float | None = None
    lng: float | None = None
    state = hass.states.get(msg["entity_id"])
    if state and ATTR_LATITUDE in state.attributes and ATTR_LONGITUDE in state.attributes:
        lat = float(state.attributes[ATTR_LATITUDE])
        lng = float(state.attributes[ATTR_LONGITUDE])
    elif hass.config.latitude is not None and hass.config.longitude is not None:
        lat = float(hass.config.latitude)
        lng = float(hass.config.longitude)

    try:
        resp = await coordinator.async_search(query=query, lat=lat, lng=lng)
    except CariMakanHalalError as err:
        connection.send_error(msg["id"], "api_error", str(err))
        return

    limit = int(msg["limit"])
    connection.send_result(
        msg["id"],
        {
            "total_matches": resp.total_matches,
            "results": [
                listing_to_dict(r.listing, r.distance_meters)
                for r in resp.results[:limit]
            ],
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/location",
        vol.Required("lat"): vol.Coerce(float),
        vol.Required("lng"): vol.Coerce(float),
    }
)
@websocket_api.async_response
async def ws_location(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict,
) -> None:
    """Fetch JAKIM-certified listings at a specific snapshot coordinate."""
    entries = hass.config_entries.async_entries(DOMAIN)
    if not entries:
        connection.send_error(msg["id"], "not_loaded", "CariMakanHalal is not loaded.")
        return

    coordinator: CariMakanHalalCoordinator = entries[0].runtime_data
    try:
        listings = await coordinator.async_get_location_listings(
            lat=float(msg["lat"]), lng=float(msg["lng"])
        )
    except CariMakanHalalError as err:
        connection.send_error(msg["id"], "api_error", str(err))
        return

    connection.send_result(
        msg["id"],
        {"listings": [listing_to_dict(item) for item in listings]},
    )
