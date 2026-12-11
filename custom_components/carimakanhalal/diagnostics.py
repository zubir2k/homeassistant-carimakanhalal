"""Diagnostics support for CariMakanHalal."""
from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant

from .coordinator import CariMakanHalalConfigEntry


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: CariMakanHalalConfigEntry
) -> dict[str, Any]:
    """Return diagnostics for a config entry."""
    coordinator = entry.runtime_data
    data = coordinator.data
    return {
        "options": dict(entry.options),
        "revision": data.revision if data else None,
        "total_listings": data.snapshot.total_listings if data else None,
        "coverage_count": len(data.coverage) if data else 0,
        "new_places_count": len(data.new_places.all_outlets) if data else 0,
        "nearby_points_count": (
            sum(len(loc.nearby_points) for loc in data.locations.values()) if data else 0
        ),
    }
