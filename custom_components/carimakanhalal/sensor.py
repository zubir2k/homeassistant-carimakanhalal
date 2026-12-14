"""Sensor platform for CariMakanHalal."""
from __future__ import annotations

import logging
from typing import Any

from homeassistant.components.sensor import SensorEntity, SensorStateClass
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .coordinator import (
    CariMakanHalalConfigEntry,
    CariMakanHalalCoordinator,
    CariMakanHalalLocationData,
    listing_to_dict,
)
from .entity import CariMakanHalalEntity

_LOGGER = logging.getLogger(__name__)

PARALLEL_UPDATES = 0
_PERSON_PREFIX = "person_"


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
            CariMakanHalalLocationNearbySensor(coordinator, "zone.home", key="home_nearby"),
        ]
    )

    added: set[str] = set()
    entry_prefix = f"{entry.entry_id}_{_PERSON_PREFIX}"

    @callback
    def _sync_people() -> None:
        if not coordinator.last_update_success or not coordinator.data:
            return

        people = {
            eid: loc
            for eid, loc in coordinator.data.locations.items()
            if eid.startswith("person.")
        }
        wanted_uids = {f"{entry_prefix}{eid.split('.', 1)[1]}" for eid in people}

        new_entities: list[SensorEntity] = []
        for eid in sorted(people):
            slug = eid.split(".", 1)[1]
            uid = f"{entry_prefix}{slug}"
            if uid not in added:
                new_entities.append(
                    CariMakanHalalLocationNearbySensor(
                        coordinator,
                        eid,
                        key=f"{_PERSON_PREFIX}{slug}",
                        person_label=people[eid].label,
                    )
                )
                added.add(uid)

        if new_entities:
            async_add_entities(new_entities)

        ent_reg = er.async_get(hass)
        for reg in er.async_entries_for_config_entry(ent_reg, entry.entry_id):
            uid = reg.unique_id
            if not uid.startswith(entry_prefix) or uid in wanted_uids:
                continue
            slug = uid[len(entry_prefix) :]
            if hass.states.get(f"person.{slug}") is not None:
                continue
            _LOGGER.info("Removing %s: person.%s no longer exists", reg.entity_id, slug)
            ent_reg.async_remove(reg.entity_id)
            added.discard(uid)

    _sync_people()
    entry.async_on_unload(coordinator.async_add_listener(_sync_people))


class CariMakanHalalTotalPremisesSensor(CariMakanHalalEntity, SensorEntity):
    """Total JAKIM-certified halal food premises indexed."""

    _attr_translation_key = "total_premises"
    _attr_icon = "mdi:silverware-fork-knife"
    _attr_native_unit_of_measurement = "premises"
    _attr_state_class = SensorStateClass.MEASUREMENT
    _unrecorded_attributes = frozenset({"covered_states"})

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
    _unrecorded_attributes = frozenset({"days", "outlets"})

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


class CariMakanHalalLocationNearbySensor(CariMakanHalalEntity, SensorEntity):
    """Nearby halal food location clusters for a tracked person or zone.home."""

    _attr_icon = "mdi:map-marker-radius"
    _attr_native_unit_of_measurement = "places"
    _attr_state_class = SensorStateClass.MEASUREMENT
    _unrecorded_attributes = frozenset({"nearby_points", "places"})

    def __init__(
        self,
        coordinator: CariMakanHalalCoordinator,
        source_entity_id: str,
        *,
        key: str,
        person_label: str | None = None,
    ) -> None:
        super().__init__(coordinator, key)
        self._source_entity_id = source_entity_id
        if person_label is not None:
            self._attr_translation_key = "person_nearby"
            self._attr_translation_placeholders = {"person": person_label}
        else:
            self._attr_translation_key = "home_nearby"

    def _location_data(self) -> CariMakanHalalLocationData | None:
        if self.coordinator.data is None:
            return None
        return self.coordinator.data.locations.get(self._source_entity_id)

    @property
    def available(self) -> bool:
        return super().available and self._location_data() is not None

    @property
    def native_value(self) -> int | None:
        loc = self._location_data()
        if loc is None:
            return None
        return sum(pt.count for pt, _ in loc.nearby_points)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        loc = self._location_data()
        if loc is None:
            return {}
        limit = self.coordinator.max_results
        attrs: dict[str, Any] = {
            "source": self._source_entity_id,
            "radius_km": self.coordinator.radius_km,
            "latitude": loc.lat,
            "longitude": loc.lng,
            "point_count": len(loc.nearby_points),
            "nearby_points": [
                {
                    "lat": pt.lat,
                    "lng": pt.lng,
                    "count": pt.count,
                    "tags": list(pt.tags),
                    "distance_km": round(dist, 2),
                }
                for pt, dist in loc.nearby_points[:50]
            ],
        }
        if loc.nearby_search is not None:
            attrs["default_query"] = self.coordinator.default_query
            attrs["places"] = [
                listing_to_dict(r.listing, r.distance_meters)
                for r in loc.nearby_search.results[:limit]
            ]
        return attrs
