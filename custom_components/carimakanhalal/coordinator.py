"""Coordinator for CariMakanHalal."""
from __future__ import annotations

from dataclasses import dataclass, field
import logging
from typing import Any

from carimakanhalal import (
    CariMakanHalalClient,
    CariMakanHalalError,
    Listing,
    MapSnapshot,
    NewPlacesResponse,
    SearchResponse,
    SnapshotPoint,
    nearby_points,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import ATTR_LATITUDE, ATTR_LONGITUDE
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.loader import async_get_integration

from .const import (
    CONF_DEFAULT_QUERY,
    CONF_MAX_RESULTS,
    CONF_RADIUS,
    DEFAULT_MAX_RESULTS,
    DEFAULT_QUERY,
    DEFAULT_RADIUS,
    DOMAIN,
    SCAN_INTERVAL,
    USER_AGENT,
    VERSION,
)

_LOGGER = logging.getLogger(__name__)

type CariMakanHalalConfigEntry = ConfigEntry[CariMakanHalalCoordinator]


@dataclass
class CariMakanHalalData:
    """Snapshot of CariMakanHalal data managed by the coordinator."""

    revision: str
    coverage: list[str]
    snapshot: MapSnapshot
    new_places: NewPlacesResponse
    nearby_points: list[tuple[SnapshotPoint, float]] = field(default_factory=list)
    nearby_search: SearchResponse | None = None
    home_lat: float | None = None
    home_lng: float | None = None


class CariMakanHalalCoordinator(DataUpdateCoordinator[CariMakanHalalData]):
    """Coordinator polling CariMakanHalal via revision check + snapshot/new-places."""

    config_entry: CariMakanHalalConfigEntry

    def __init__(self, hass: HomeAssistant, entry: CariMakanHalalConfigEntry) -> None:
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=SCAN_INTERVAL,
        )
        session = async_get_clientsession(hass)
        self.client = CariMakanHalalClient(
            session=session,
            user_agent=USER_AGENT.format(version=VERSION),
        )
        self._last_revision: str | None = None
        self._cached_snapshot: MapSnapshot | None = None
        self._cached_coverage: list[str] | None = None
        self._was_unavailable = False

    @property
    def radius_km(self) -> float:
        return float(self.config_entry.options.get(CONF_RADIUS, DEFAULT_RADIUS))

    @property
    def max_results(self) -> int:
        return int(self.config_entry.options.get(CONF_MAX_RESULTS, DEFAULT_MAX_RESULTS))

    @property
    def default_query(self) -> str:
        return str(self.config_entry.options.get(CONF_DEFAULT_QUERY, DEFAULT_QUERY)).strip()

    def _get_home_coords(self) -> tuple[float | None, float | None]:
        state = self.hass.states.get("zone.home")
        if state and ATTR_LATITUDE in state.attributes and ATTR_LONGITUDE in state.attributes:
            return float(state.attributes[ATTR_LATITUDE]), float(state.attributes[ATTR_LONGITUDE])
        if self.hass.config.latitude is not None and self.hass.config.longitude is not None:
            return float(self.hass.config.latitude), float(self.hass.config.longitude)
        return None, None

    async def _async_update_data(self) -> CariMakanHalalData:
        try:
            integration = await async_get_integration(self.hass, DOMAIN)
            if integration.version:
                self.client._user_agent = USER_AGENT.format(version=integration.version)

            revision = await self.client.get_revision()
            if self._cached_coverage is None:
                self._cached_coverage = await self.client.get_coverage()

            if self._cached_snapshot is None or revision != self._last_revision:
                self._cached_snapshot = await self.client.get_snapshot()
                self._last_revision = revision

            new_places = await self.client.get_new_places()

            home_lat, home_lng = self._get_home_coords()
            near_pts: list[tuple[SnapshotPoint, float]] = []
            near_search: SearchResponse | None = None

            if home_lat is not None and home_lng is not None:
                near_pts = nearby_points(
                    self._cached_snapshot.locations,
                    lat=home_lat,
                    lng=home_lng,
                    radius_km=self.radius_km,
                )
                if self.default_query:
                    near_search = await self.client.search(
                        self.default_query, lat=home_lat, lng=home_lng
                    )

            if self._was_unavailable:
                _LOGGER.info("CariMakanHalal service is back online (revision %s)", revision)
                self._was_unavailable = False

            return CariMakanHalalData(
                revision=revision,
                coverage=self._cached_coverage,
                snapshot=self._cached_snapshot,
                new_places=new_places,
                nearby_points=near_pts,
                nearby_search=near_search,
                home_lat=home_lat,
                home_lng=home_lng,
            )
        except CariMakanHalalError as err:
            if not self._was_unavailable:
                _LOGGER.warning("Error communicating with CariMakanHalal: %s", err)
                self._was_unavailable = True
            raise UpdateFailed(f"Error communicating with CariMakanHalal: {err}") from err

    async def async_search(
        self, query: str, lat: float | None = None, lng: float | None = None
    ) -> SearchResponse:
        """Execute a live search query via the client."""
        return await self.client.search(query=query, lat=lat, lng=lng)

    async def async_get_location_listings(self, lat: float, lng: float) -> list[Listing]:
        """Fetch listings at a specific snapshot coordinate."""
        return await self.client.get_location_listings(lat=lat, lng=lng)


def listing_to_dict(listing: Listing, distance_meters: float | None = None) -> dict[str, Any]:
    """Serialize a Listing for entity attributes, services, and websocket responses."""
    data: dict[str, Any] = {
        "comp_code": listing.comp_code,
        "name": listing.name,
        "brand": listing.brand,
        "address": listing.address,
        "state": listing.state,
        "negeri": listing.negeri,
        "expiry": listing.expiry,
        "is_expired": listing.is_expired,
        "lat": listing.lat,
        "lng": listing.lng,
        "menu_tags": list(listing.menu_tags),
        "menu_items": listing.menu_items,
    }
    if distance_meters is not None:
        data["distance_meters"] = round(distance_meters, 1)
        data["distance_km"] = round(distance_meters / 1000.0, 2)
    return data
