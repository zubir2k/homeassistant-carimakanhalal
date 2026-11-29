"""Service actions for CariMakanHalal."""
from __future__ import annotations

import voluptuous as vol

from carimakanhalal import CariMakanHalalError
from homeassistant.const import ATTR_LATITUDE, ATTR_LONGITUDE
from homeassistant.core import (
    HomeAssistant,
    ServiceCall,
    ServiceResponse,
    SupportsResponse,
)
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv

from .const import (
    DEFAULT_MAX_RESULTS,
    DOMAIN,
    MAX_MAX_RESULTS,
    MIN_MAX_RESULTS,
)
from .coordinator import CariMakanHalalCoordinator, listing_to_dict

SERVICE_SEARCH = "search"
SERVICE_GET_NEW_PLACES = "get_new_places"

ATTR_QUERY = "query"
ATTR_ENTITY_ID = "entity_id"
ATTR_LIMIT = "limit"
ATTR_STATE = "state"

SEARCH_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_QUERY): cv.string,
        vol.Exclusive(ATTR_ENTITY_ID, "target"): cv.entity_id,
        vol.Inclusive(ATTR_LATITUDE, "coords"): cv.latitude,
        vol.Inclusive(ATTR_LONGITUDE, "coords"): cv.longitude,
        vol.Optional(ATTR_LIMIT, default=DEFAULT_MAX_RESULTS): vol.All(
            vol.Coerce(int), vol.Range(min=MIN_MAX_RESULTS, max=MAX_MAX_RESULTS)
        ),
    }
)

NEW_PLACES_SCHEMA = vol.Schema(
    {
        vol.Optional(ATTR_STATE): cv.string,
        vol.Optional(ATTR_LIMIT, default=DEFAULT_MAX_RESULTS): vol.All(
            vol.Coerce(int), vol.Range(min=MIN_MAX_RESULTS, max=MAX_MAX_RESULTS)
        ),
    }
)


def _get_coordinator(hass: HomeAssistant) -> CariMakanHalalCoordinator:
    entries = hass.config_entries.async_entries(DOMAIN)
    if not entries:
        raise ServiceValidationError("CariMakanHalal integration is not loaded.")
    coordinator: CariMakanHalalCoordinator | None = getattr(entries[0], "runtime_data", None)
    if coordinator is None:
        raise ServiceValidationError("CariMakanHalal coordinator is not initialized.")
    return coordinator


def _resolve_coords(hass: HomeAssistant, data: dict) -> tuple[float | None, float | None]:
    if ATTR_LATITUDE in data and ATTR_LONGITUDE in data:
        return float(data[ATTR_LATITUDE]), float(data[ATTR_LONGITUDE])
    entity_id = data.get(ATTR_ENTITY_ID, "zone.home")
    state = hass.states.get(entity_id)
    if state is None or ATTR_LATITUDE not in state.attributes or ATTR_LONGITUDE not in state.attributes:
        if ATTR_ENTITY_ID in data:
            raise ServiceValidationError(
                f"Entity '{entity_id}' has no GPS latitude and longitude."
            )
        return None, None
    return float(state.attributes[ATTR_LATITUDE]), float(state.attributes[ATTR_LONGITUDE])


def async_setup_services(hass: HomeAssistant) -> None:
    """Register CariMakanHalal services."""

    async def _handle_search(call: ServiceCall) -> ServiceResponse:
        coordinator = _get_coordinator(hass)
        query = str(call.data[ATTR_QUERY]).strip()
        if not query:
            raise ServiceValidationError("Search query cannot be empty.")
        lat, lng = _resolve_coords(hass, call.data)
        limit = int(call.data[ATTR_LIMIT])

        try:
            resp = await coordinator.async_search(query=query, lat=lat, lng=lng)
        except CariMakanHalalError as err:
            raise ServiceValidationError(f"CariMakanHalal search failed: {err}") from err

        return {
            "query": query,
            "total_matches": resp.total_matches,
            "results": [
                listing_to_dict(r.listing, r.distance_meters)
                for r in resp.results[:limit]
            ],
        }

    async def _handle_get_new_places(call: ServiceCall) -> ServiceResponse:
        coordinator = _get_coordinator(hass)
        state_filter = str(call.data.get(ATTR_STATE) or "").strip().lower()
        limit = int(call.data[ATTR_LIMIT])

        if coordinator.data is not None:
            outlets = coordinator.data.new_places.all_outlets
            last_refresh = coordinator.data.new_places.last_refresh
        else:
            try:
                resp = await coordinator.client.get_new_places()
            except CariMakanHalalError as err:
                raise ServiceValidationError(f"Failed to fetch new places: {err}") from err
            outlets = resp.all_outlets
            last_refresh = resp.last_refresh

        if state_filter:
            outlets = [o for o in outlets if state_filter in o.state.lower()]

        return {
            "last_refresh": last_refresh,
            "count": len(outlets),
            "outlets": [listing_to_dict(o) for o in outlets[:limit]],
        }

    if not hass.services.has_service(DOMAIN, SERVICE_SEARCH):
        hass.services.async_register(
            DOMAIN,
            SERVICE_SEARCH,
            _handle_search,
            schema=SEARCH_SCHEMA,
            supports_response=SupportsResponse.ONLY,
        )

    if not hass.services.has_service(DOMAIN, SERVICE_GET_NEW_PLACES):
        hass.services.async_register(
            DOMAIN,
            SERVICE_GET_NEW_PLACES,
            _handle_get_new_places,
            schema=NEW_PLACES_SCHEMA,
            supports_response=SupportsResponse.ONLY,
        )


def async_unload_services(hass: HomeAssistant) -> None:
    """Unload CariMakanHalal services."""
    for service in (SERVICE_SEARCH, SERVICE_GET_NEW_PLACES):
        if hass.services.has_service(DOMAIN, service):
            hass.services.async_remove(DOMAIN, service)
