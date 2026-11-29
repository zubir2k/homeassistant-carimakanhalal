"""Tests for manifest, brand assets, version sync, and quality scale."""
from __future__ import annotations

import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
INTEGRATION_DIR = ROOT / "custom_components" / "carimakanhalal"


def test_manifest_hassfest_key_order_and_version_sync() -> None:
    manifest = json.loads((INTEGRATION_DIR / "manifest.json").read_text(encoding="utf-8"))
    keys = list(manifest.keys())
    assert keys[0] == "domain"
    assert keys[1] == "name"
    assert keys[2:] == sorted(keys[2:]), f"Remaining keys not sorted: {keys[2:]}"

    version = manifest["version"]
    const_text = (INTEGRATION_DIR / "const.py").read_text(encoding="utf-8")
    assert f'VERSION = "{version}"' in const_text

    card_text = (INTEGRATION_DIR / "frontend" / "carimakanhalal-card.js").read_text(
        encoding="utf-8"
    )
    m = re.search(r'CARD_VERSION\s*=\s*"([^"]+)"', card_text)
    assert m is not None and m.group(1) == version


def test_brand_directory_contains_only_8_pngs() -> None:
    brand_dir = INTEGRATION_DIR / "brand"
    expected = {
        "icon.png",
        "icon@2x.png",
        "logo.png",
        "logo@2x.png",
        "dark_icon.png",
        "dark_icon@2x.png",
        "dark_logo.png",
        "dark_logo@2x.png",
    }
    actual = {p.name for p in brand_dir.iterdir()}
    assert actual == expected
    for name in expected:
        assert (brand_dir / name).stat().st_size > 0
