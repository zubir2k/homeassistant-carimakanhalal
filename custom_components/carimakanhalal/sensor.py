"""Sensor platform for CariMakanHalal."""
from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity, SensorStateClass
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .coordinator import CariMakanHalalConfigEntry, CariMakanHalalCoordinator, listing_to_dict
from .entity import CariMakanHalalEntity

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: CariMakanHalalConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up CariMakanHalal sensors from a config entry."""
    coordinator = entry.runtime_data
    async_add_entities(
        [
            CariMakanHalalTotalPremisesSensor(coordinator),
            CariMakanHalalNewPlacesSensor(coordinator),
            CariMakanHalalHomeNearbySensor(coordinator),
        ]
    )


class CariMakanHalalTotalPremisesSensor(CariMakanHalalEntity, SensorEntity):
    """Total JAKIM-certified halal food premises indexed."""

    _attr_translation_key = "total_premises"
    _attr_icon = "mdi:silverware-fork-knife"
    _attr_native_unit_of_measurement = "premises"
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, coordinator: CariMakanHalalCoordinator) -> None:
        super().__init__(coordinator, "total_premises")

    @property
    def native_value(self) -> int | None:
        if self.coordinator.data is None:
            return None
        return self.coordinator.data.snapshot.total_listings

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        if self.coordinator.data is None:
            return {}
        data = self.coordinator.data
        return {
            "revision": data.revision,
            "peninsular_count": data.snapshot.peninsular_count,
            "east_count": data.snapshot.east_count,
            "covered_states": data.coverage,
        }


class CariMakanHalalNewPlacesSensor(CariMakanHalalEntity, SensorEntity):
    """Recently added/updated halal-certified outlets."""

    _attr_translation_key = "new_places"
    _attr_icon = "mdi:store-plus"
    _attr_native_unit_of_measurement = "outlets"
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, coordinator: CariMakanHalalCoordinator) -> None:
        super().__init__(coordinator, "new_places")

    @property
    def native_value(self) -> int | None:
        if self.coordinator.data is None:
            return None
        return len(self.coordinator.data.new_places.all_outlets)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        if self.coordinator.data is None:
            return {}
        np_resp = self.coordinator.data.new_places
        limit = self.coordinator.max_results
        outlets = [listing_to_dict(o) for o in np_resp.all_outlets[:limit]]
        return {
            "last_refresh": np_resp.last_refresh,
            "days": [d.day for d in np_resp.days],
            "outlets": outlets,
        }


class CariMakanHalalHomeNearbySensor(CariMakanHalalEntity, SensorEntity):
    """Nearby halal food location clusters around zone.home."""

    _attr_translation_key = "home_nearby"
    _attr_icon = "mdi:map-marker-radius"
    _attr_native_unit_of_measurement = "places"
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, coordinator: CariMakanHalalCoordinator) -> None:
        super().__init__(coordinator, "home_nearby")

    @property
    def native_value(self) -> int | None:
        if self.coordinator.data is None:
            return None
        return sum(pt.count for pt, _ in self.coordinator.data.nearby_points)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        if self.coordinator.data is None:
            return {}
        data = self.coordinator.data
        limit = self.coordinator.max_results
        attrs: dict[str, Any] = {
            "radius_km": self.coordinator.radius_km,
            "latitude": data.home_lat,
            "longitude": data.home_lng,
            "point_count": len(data.nearby_points),
            "nearby_points": [
                {
                    "lat": pt.lat,
                    "lng": pt.lng,
                    "count": pt.count,
                    "tags": list(pt.tags),
                    "distance_km": round(dist, 2),
                }
                for pt, dist in data.nearby_points[:limit]
            ],
        }
        if data.nearby_search is not None:
            attrs["default_query"] = self.coordinator.default_query
            attrs["places"] = [
                listing_to_dict(r.listing, r.distance_meters)
                for r in data.nearby_search.results[:limit]
            ]
        return attrs
