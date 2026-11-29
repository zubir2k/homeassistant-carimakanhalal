# Privacy & Data Policy

Your privacy is a core principle in the design of the **CariMakanHalal** Home Assistant integration. This document details how data and location information are handled.

---

## 1. Local-First Background Polling
* **No Outbound Location by Default**: During scheduled 6-hour polling, the coordinator fetches only the public dataset revision (`/api/map/revision`), state coverage (`/api/coverage`), full Malaysia map snapshot (`/api/map/snapshot` when the revision changes), and nationwide new places (`/api/new-places`). **No `person.*` or `zone.home` GPS coordinates are sent in these requests.**
* **Local Spatial Calculation**: Calculating Haversine distances and filtering nearby halal food points within your configured radius (`radius_km`) for each tracked `person.*` and `zone.home` runs **100% locally in Python** against the cached snapshot.
* **Optional `default_query` Exception**: If you explicitly configure a non-empty **Default search keyword** (`default_query`, blank by default) in the integration options, the coordinator will query `/api/search?q=...&lat=...&lng=...` for each tracked entity's coordinates.

## 2. On-Demand Map & Search Behavior
* **Unfiltered Map (`All`)**: Plots `nearby_points` already stored locally on your sensor — **no user GPS is transmitted**.
* **Pin Inspection (`carimakanhalal/location`)**: Clicking a map pin sends **only the shop/cluster's snapshot coordinates** to `/api/map/location?lat=...&lng=...` to retrieve outlet details, never your own location.
* **Keyword Search (`Cari` / `carimakanhalal.search`)**: When you actively run a keyword search in the Lovelace card or via the `carimakanhalal.search` service, `q`, `lat`, and `lng` of the selected `person.*` or `zone.home` are sent to `https://carimakanhalal.com/api/search` so results can be sorted by distance. **No Home Assistant usernames, entity IDs, or device identifiers are ever included.**

## 3. Third-Party Services & Links
* **Map Tiles**: The bundled Lovelace map card (`carimakanhalal-card`) loads OpenStreetMap tiles (light mode, with `strict-origin-when-cross-origin` referrer policy) or CARTO tiles (dark mode) directly in your browser for the visible viewport.
* **Info & Navigation**: Tapping **`i` (Info)** opens `carimakanhalal.com` in your browser; tapping **Navigate** on mobile launches your device's native navigation app (`maps://` on iOS, `geo:` on Android). No Home Assistant tokens or personal history are shared.

## 4. Telemetry & Analytics
* This integration contains **no telemetry, no tracking scripts, and no usage analytics**.

---

If you have any questions or concerns regarding privacy, feel free to open an issue on our [GitHub repository](https://github.com/zubir2k/homeassistant-carimakanhalal/issues).
