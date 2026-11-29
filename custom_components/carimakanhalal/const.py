"""Constants for CariMakanHalal integration."""
from __future__ import annotations

from datetime import timedelta

DOMAIN = "carimakanhalal"
NAME = "CariMakanHalal"
VERSION = "0.3.0"

ATTRIBUTION = "Data provided by CariMakanHalal (carimakanhalal.com) & JAKIM"

CONF_RADIUS = "radius_km"
CONF_MAX_RESULTS = "max_results"
CONF_DEFAULT_QUERY = "default_query"

DEFAULT_RADIUS = 5.0
MIN_RADIUS = 1.0
MAX_RADIUS = 50.0

DEFAULT_MAX_RESULTS = 10
MIN_MAX_RESULTS = 1
MAX_MAX_RESULTS = 25

DEFAULT_QUERY = ""

SCAN_INTERVAL = timedelta(hours=6)

USER_AGENT = "HomeAssistant-CariMakanHalal/{version} (+https://github.com/zubir2k/homeassistant-carimakanhalal)"
