"""Base entity for CariMakanHalal."""
from __future__ import annotations

from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import ATTRIBUTION, DOMAIN, NAME
from .coordinator import CariMakanHalalCoordinator


class CariMakanHalalEntity(CoordinatorEntity[CariMakanHalalCoordinator]):
    """Base entity for CariMakanHalal sensors."""

    _attr_has_entity_name = True
    _attr_attribution = ATTRIBUTION

    def __init__(self, coordinator: CariMakanHalalCoordinator, key: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{coordinator.config_entry.entry_id}_{key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, coordinator.config_entry.entry_id)},
            name=NAME,
            manufacturer="CariMakanHalal",
            model="JAKIM Halal Directory",
            entry_type=DeviceEntryType.SERVICE,
            configuration_url="https://carimakanhalal.com/discover",
        )
