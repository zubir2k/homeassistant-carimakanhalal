"""Tests for CariMakanHalal coordinator, models serialization, and config flow."""
from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

from carimakanhalal import (
    Listing,
    MapSnapshot,
    NewPlacesDay,
    NewPlacesGroup,
    NewPlacesResponse,
    SearchResponse,
    SearchResult,
    SnapshotPoint,
)

from custom_components.carimakanhalal.config_flow import _async_can_reach, _clean
from custom_components.carimakanhalal.const import CONF_DEFAULT_QUERY, CONF_MAX_RESULTS, CONF_RADIUS
from custom_components.carimakanhalal.coordinator import (
    CariMakanHalalData,
    CariMakanHalalLocationData,
    listing_to_dict,
)


def test_clean_options() -> None:
    cleaned = _clean(
        {
            CONF_RADIUS: 10,
            CONF_MAX_RESULTS: "15",
            CONF_DEFAULT_QUERY: "  kopi  ",
        }
    )
    assert cleaned == {
        CONF_RADIUS: 10.0,
        CONF_MAX_RESULTS: 15,
        CONF_DEFAULT_QUERY: "kopi",
    }


def test_listing_to_dict_serializes_distance() -> None:
    listing = Listing(
        comp_code="COMP-1",
        name="ZUS COFFEE",
        brand="ZUS COFFEE",
        address="Kajang",
        state="Selangor",
        negeri=10,
        expiry="15/11/2099",
        lat=3.0,
        lng=101.7,
        menu_tags=("kopi",),
        menu_items=100,
    )
    payload = listing_to_dict(listing, distance_meters=1250.0)
    assert payload["comp_code"] == "COMP-1"
    assert payload["distance_km"] == 1.25
    assert payload["is_expired"] is False
    assert payload["menu_tags"] == ["kopi"]


async def test_can_reach_success_and_failure() -> None:
    hass = MagicMock()
    with (
        patch(
            "custom_components.carimakanhalal.config_flow.async_get_integration",
            new=AsyncMock(return_value=MagicMock(version="0.1.0")),
        ),
        patch("custom_components.carimakanhalal.config_flow.async_get_clientsession"),
        patch(
            "custom_components.carimakanhalal.config_flow.CariMakanHalalClient.get_revision",
            new=AsyncMock(return_value="14339-abc"),
        ),
    ):
        assert await _async_can_reach(hass) is True

    from carimakanhalal import CariMakanHalalConnectionError

    with (
        patch(
            "custom_components.carimakanhalal.config_flow.async_get_integration",
            new=AsyncMock(return_value=MagicMock(version="0.1.0")),
        ),
        patch("custom_components.carimakanhalal.config_flow.async_get_clientsession"),
        patch(
            "custom_components.carimakanhalal.config_flow.CariMakanHalalClient.get_revision",
            new=AsyncMock(side_effect=CariMakanHalalConnectionError("boom")),
        ),
    ):
        assert await _async_can_reach(hass) is False


def test_sample_models_compatibility() -> None:
    snap = MapSnapshot(
        revision="14339-abc",
        query="",
        total_listings=1,
        peninsular_count=1,
        east_count=0,
        locations=[SnapshotPoint(lat=2.99, lng=101.79, count=1, tags=("kopi",))],
    )
    assert snap.total_listings == 1

    np_resp = NewPlacesResponse(
        days=[NewPlacesDay(day="2026-11-28", groups=[NewPlacesGroup(comp_code="C1", label="B1", outlets=[])])],
        last_refresh="2026-11-28",
    )
    assert np_resp.all_outlets == []

    sr = SearchResponse(results=[SearchResult(listing=Listing("C1", "N1", None, "A", "Selangor", 10, None, 3.0, 101.7), distance_meters=100.0)], total_matches=1)
    assert sr.total_matches == 1

    loc = CariMakanHalalLocationData(
        entity_id="person.zubir",
        label="Zubir",
        lat=2.992,
        lng=101.79,
        nearby_points=[(SnapshotPoint(lat=2.99, lng=101.79, count=2, tags=("kopi",)), 0.2)],
    )
    data = CariMakanHalalData(
        revision="14339-abc",
        coverage=["MY-10"],
        snapshot=snap,
        new_places=np_resp,
        locations={"person.zubir": loc},
    )
    assert data.locations["person.zubir"].label == "Zubir"


async def test_diagnostics_counts_nearby_points_from_locations() -> None:
    from custom_components.carimakanhalal.diagnostics import (
        async_get_config_entry_diagnostics,
    )

    snap = MapSnapshot(
        revision="14339-abc",
        query="",
        total_listings=1,
        peninsular_count=1,
        east_count=0,
        locations=[SnapshotPoint(lat=2.99, lng=101.79, count=1, tags=("kopi",))],
    )
    np_resp = NewPlacesResponse(
        days=[NewPlacesDay(day="2026-11-28", groups=[NewPlacesGroup(comp_code="C1", label="B1", outlets=[])])],
        last_refresh="2026-11-28",
    )
    loc = CariMakanHalalLocationData(
        entity_id="person.zubir",
        label="Zubir",
        lat=2.992,
        lng=101.79,
        nearby_points=[
            (SnapshotPoint(lat=2.99, lng=101.79, count=2, tags=("kopi",)), 0.2),
            (SnapshotPoint(lat=2.98, lng=101.78, count=1, tags=("teh",)), 0.5),
        ],
    )
    data = CariMakanHalalData(
        revision="14339-abc",
        coverage=["MY-10"],
        snapshot=snap,
        new_places=np_resp,
        locations={"person.zubir": loc},
    )
    entry = MagicMock()
    entry.options = {"radius_km": 5.0}
    entry.runtime_data = MagicMock(data=data)

    diag = await async_get_config_entry_diagnostics(MagicMock(), entry)
    assert diag["nearby_points_count"] == 2
    assert diag["revision"] == "14339-abc"
    assert diag["total_listings"] == 1
