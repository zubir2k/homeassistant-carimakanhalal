const CARD_VERSION = "0.3.0";
const STATIC_BASE = "/carimakanhalal_static";

const CMH_LOGO_SVG = `
<svg viewBox="0 0 256 256" aria-hidden="true" class="cmh-logo-svg">
  <g transform="translate(15 0)">
    <path d="M196.2 206.6 A104 104 0 1 1 196.2 49.4 L163.4 87.3 A54 54 0 1 0 163.4 168.7 Z"/>
    <circle cx="168" cy="128" r="28"/>
  </g>
</svg>`;

const ICON_LOCATE = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style="display:block;margin:7px auto;"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8m8.94 3A8.994 8.994 0 0 0 13 3.06V1h-2v2.06A8.994 8.994 0 0 0 3.06 11H1v2h2.06A8.994 8.994 0 0 0 11 20.94V23h2v-2.06A8.994 8.994 0 0 0 20.94 13H23v-2zM12 19a7 7 0 1 1 0-14 7 7 0 0 1 0 14"/></svg>`;

let leafletPromise = null;

function ensureLeafletLoaded() {
  if (window.L && window.L.map) return Promise.resolve(window.L);
  if (leafletPromise) return leafletPromise;

  leafletPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${STATIC_BASE}/leaflet.js`;
    script.onload = () => resolve(window.L);
    script.onerror = () => reject(new Error("Failed to load bundled Leaflet"));
    document.head.appendChild(script);
  });
  return leafletPromise;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cleanPremiseName(rawName) {
  const name = String(rawName || "Unknown").trim();
  const cleaned = name
    .replace(/,\s*\([^)]*(?:SDN\.?\s*BHD\.?|BHD\.?|ENTERPRISE|TRADING)[^)]*\)\s*$/i, "")
    .trim();
  return cleaned || name;
}

function buildWebsiteHref(item) {
  const q = item.name || item.brand || "";
  return `https://carimakanhalal.com/discover?q=${encodeURIComponent(q)}`;
}

function buildNavigateAction(item) {
  const ua = navigator.userAgent || "";
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const lat = encodeURIComponent(item.lat);
  const lng = encodeURIComponent(item.lng);
  const labelName = encodeURIComponent(cleanPremiseName(item.name));

  if (isIOS) {
    return { href: `maps://?daddr=${lat},${lng}&q=${labelName}`, external: false };
  }
  if (isAndroid) {
    return { href: `geo:${lat},${lng}?q=${lat},${lng}(${labelName})`, external: false };
  }
  return { href: buildWebsiteHref(item), external: true };
}

class CariMakanHalalCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._activeEntity = "zone.home";
    this._tab = "search";
    this._query = "";
    this._loading = false;
    this._error = "";
    this._searchResults = null;
    this._totalMatches = 0;
    this._initialized = false;
    this._map = null;
    this._tileLayer = null;
    this._markersLayer = null;
    this._markerByCode = new Map();
    this._lastDark = null;
    this._userInteracted = false;
    this._ro = null;
    this._lastW = 0;
    this._lastH = 0;
  }

  static getConfigElement() {
    return document.createElement("carimakanhalal-card-editor");
  }

  static getStubConfig() {
    return {
      title: "CariMakanHalal",
      default_query: "kopi",
      max_results: 8,
      show_header: true,
      show_map: true,
      map_height: 220,
      dark_tiles: "auto",
    };
  }

  setConfig(config) {
    if (!config || typeof config !== "object") {
      throw new Error("Invalid configuration");
    }
    this._config = {
      title: config.title || "CariMakanHalal",
      entity: config.entity || "",
      default_query: config.default_query || "",
      max_results: Number(config.max_results) > 0 ? Number(config.max_results) : 8,
      accent_color: config.accent_color || "",
      show_header: config.show_header !== false,
      show_map: config.show_map !== false,
      map_height: Number(config.map_height) >= 150 ? Number(config.map_height) : 220,
      dark_tiles: config.dark_tiles || "auto",
    };
    this._activeEntity = this._config.entity || "";
    this._userInteracted = false;

    if (
      this._config.accent_color &&
      typeof CSS !== "undefined" &&
      CSS.supports("color", this._config.accent_color)
    ) {
      this.style.setProperty("--cmh-accent", this._config.accent_color);
    } else {
      this.style.removeProperty("--cmh-accent");
    }

    this.style.setProperty("--cmh-map-height", `${this._config.map_height}px`);

    if (!this._query && this._config.default_query) {
      this._query = this._config.default_query;
    }

    this._render();
    if (this._hass && this._query && this._searchResults === null) {
      this._runSearch(this._query);
    }
  }

  set hass(hass) {
    const firstSet = !this._hass;
    this._hass = hass;
    if (firstSet || !this._activeEntity) {
      const entities = this._getLocationEntities();
      if (!this._activeEntity || !entities.some((e) => e.id === this._activeEntity)) {
        this._activeEntity = entities[0]?.id || "zone.home";
      }
    }
    if (firstSet && this._query && this._searchResults === null) {
      this._runSearch(this._query);
    }
    this._updateDynamicParts();
  }

  getCardSize() {
    return 7;
  }

  disconnectedCallback() {
    if (this._ro) {
      this._ro.disconnect();
      this._ro = null;
    }
    if (this._map) {
      this._map.remove();
      this._map = null;
    }
  }

  _isDarkTiles() {
    if (this._config.dark_tiles === "true") return true;
    if (this._config.dark_tiles === "false") return false;
    return Boolean(this._hass?.themes?.darkMode);
  }

  /**
   * Show the currently logged-in HA user's person.* first (traveller-first),
   * followed by zone.home and any explicitly configured entity.
   */
  _getLocationEntities() {
    if (!this._hass?.states) return [];
    const list = [];
    const seen = new Set();
    const userId = this._hass.user?.id;
    const configured = this._config.entity;

    const addEntity = (eid) => {
      if (!eid || seen.has(eid)) return;
      const st = this._hass.states[eid];
      if (st?.attributes?.latitude != null && st?.attributes?.longitude != null) {
        seen.add(eid);
        list.push({
          id: eid,
          label: st.attributes.friendly_name || eid.replace(/^(person|zone)\./, ""),
          lat: Number(st.attributes.latitude),
          lng: Number(st.attributes.longitude),
        });
      }
    };

    if (configured) addEntity(configured);

    if (userId) {
      const ownPerson = Object.keys(this._hass.states).find(
        (eid) =>
          eid.startsWith("person.") &&
          this._hass.states[eid]?.attributes?.user_id === userId
      );
      if (ownPerson) addEntity(ownPerson);
    }

    addEntity("zone.home");

    return list;
  }

  _getActiveCoords() {
    const st = this._hass?.states?.[this._activeEntity];
    if (st?.attributes?.latitude != null && st?.attributes?.longitude != null) {
      return {
        lat: Number(st.attributes.latitude),
        lng: Number(st.attributes.longitude),
        label: st.attributes.friendly_name || this._activeEntity,
      };
    }
    const home = this._hass?.states?.["zone.home"];
    if (home?.attributes?.latitude != null && home?.attributes?.longitude != null) {
      return {
        lat: Number(home.attributes.latitude),
        lng: Number(home.attributes.longitude),
        label: home.attributes.friendly_name || "Home",
      };
    }
    return {
      lat: Number(this._hass?.config?.latitude || 3.139),
      lng: Number(this._hass?.config?.longitude || 101.6869),
      label: "Malaysia",
    };
  }

  async _runSearch(query) {
    const trimmed = String(query || "").trim();
    this._query = trimmed;
    if (!trimmed || !this._hass) {
      this._searchResults = [];
      this._totalMatches = 0;
      this._error = "";
      this._updateDynamicParts();
      return;
    }

    this._loading = true;
    this._error = "";
    this._updateDynamicParts();

    try {
      const resp = await this._hass.callWS({
        type: "carimakanhalal/search",
        query: trimmed,
        entity_id: this._activeEntity || "zone.home",
        limit: this._config.max_results || 8,
      });
      this._searchResults = resp?.results || [];
      this._totalMatches = Number(resp?.total_matches || this._searchResults.length);
    } catch (err) {
      this._error = err?.message || "Search failed";
      this._searchResults = [];
      this._totalMatches = 0;
    } finally {
      this._loading = false;
      this._updateDynamicParts();
    }
  }

  _getEntityState(entityId) {
    return this._hass?.states?.[entityId] || null;
  }

  _getNewPlaces() {
    const entity = this._getEntityState("sensor.carimakanhalal_new_places");
    return entity?.attributes?.outlets || [];
  }

  _getTotalPremises() {
    const entity = this._getEntityState("sensor.carimakanhalal_total_premises");
    return entity?.state && entity.state !== "unavailable" ? entity.state : null;
  }

  _getActiveNearbySensor() {
    if (!this._hass?.states) return null;
    const target = this._activeEntity || "zone.home";
    const match = Object.values(this._hass.states).find(
      (st) =>
        st.entity_id.startsWith("sensor.") &&
        st.attributes?.source === target &&
        Array.isArray(st.attributes?.nearby_points)
    );
    return match || this._getEntityState("sensor.carimakanhalal_home_nearby");
  }

  _getRadiusKm() {
    const sensor = this._getActiveNearbySensor();
    return Number(sensor?.attributes?.radius_km || 5);
  }

  _getActiveItems() {
    if (this._tab === "new") {
      return this._getNewPlaces().slice(0, this._config.max_results || 8);
    }
    if (this._searchResults !== null) {
      return this._searchResults;
    }
    return this._getActiveNearbySensor()?.attributes?.places || [];
  }

  async _initMap() {
    if (!this._config.show_map || this._map) return;
    const el = this.shadowRoot?.getElementById("cmh-map");
    if (!el) return;

    try {
      const L = await ensureLeafletLoaded();
      if (this._map) return;

      const coords = this._getActiveCoords();
      this._userInteracted = false;
      this._map = L.map(el, {
        zoomControl: true,
        attributionControl: true,
        scrollWheelZoom: false,
      });
      this._map.setView([coords.lat, coords.lng], 13);

      this._syncMapTiles(L);
      this._markersLayer = L.layerGroup().addTo(this._map);

      this._map.on("dragstart", () => {
        this._userInteracted = true;
      });
      this._map.on("zoomstart", (e) => {
        if (e && e.originalEvent) this._userInteracted = true;
      });

      // Locate control under zoom buttons (Jejak Masjid pattern)
      const card = this;
      const Locate = L.Control.extend({
        options: { position: "topleft" },
        onAdd() {
          const bar = L.DomUtil.create("div", "leaflet-bar leaflet-control");
          const a = L.DomUtil.create("a", "", bar);
          a.href = "#";
          a.role = "button";
          a.title = "Current location";
          a.ariaLabel = "Current location";
          a.innerHTML = ICON_LOCATE;
          L.DomEvent.disableClickPropagation(bar);
          L.DomEvent.on(a, "click", (e) => {
            L.DomEvent.preventDefault(e);
            card._userInteracted = false;
            card._fitOrCenter(true);
          });
          return bar;
        },
      });
      new Locate().addTo(this._map);

      // ResizeObserver + delayed invalidateSize so Leaflet renders reliably in HA shadow DOM
      this._lastW = 0;
      this._lastH = 0;
      this._ro = new ResizeObserver(() => {
        if (!this._map || !el.clientWidth || !el.clientHeight) return;
        const w = el.clientWidth;
        const h = el.clientHeight;
        if (Math.abs(w - this._lastW) > 2 || Math.abs(h - this._lastH) > 2) {
          this._lastW = w;
          this._lastH = h;
          this._map._sizeChanged = true;
          this._map.invalidateSize({ pan: false });
          if (!this._userInteracted) this._fitOrCenter();
        }
      });
      this._ro.observe(el);

      setTimeout(() => {
        if (!this._map) return;
        this._map._sizeChanged = true;
        this._map.invalidateSize({ pan: false });
        if (!this._userInteracted) this._fitOrCenter();
      }, 150);
      setTimeout(() => {
        if (!this._map) return;
        this._map._sizeChanged = true;
        this._map.invalidateSize({ pan: false });
        if (!this._userInteracted) this._fitOrCenter();
      }, 450);

      this._updateMapMarkers();
    } catch (err) {
      console.warn("CariMakanHalal map init failed:", err);
    }
  }

  _syncMapTiles(L) {
    if (!this._map) return;
    const dark = this._isDarkTiles();
    if (this._lastDark === dark && this._tileLayer) return;
    this._lastDark = dark;
    if (this._tileLayer) {
      this._map.removeLayer(this._tileLayer);
    }
    if (dark) {
      this._tileLayer = L.tileLayer(
        "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
        {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap &copy; CARTO | CariMakanHalal',
        }
      ).addTo(this._map);
    } else {
      // HA pages send no Referer, and OSM blocks tiles without referrerPolicy
      this._tileLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        referrerPolicy: "strict-origin-when-cross-origin",
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> | CariMakanHalal',
      }).addTo(this._map);
    }
  }

  _fitOrCenter(force = false) {
    if (!this._map) return;
    if (this._userInteracted && !force) return;

    const coords = this._getActiveCoords();
    const items = this._getActiveItems();
    const pts = [[coords.lat, coords.lng]];
    items.forEach((item) => {
      if (item.lat != null && item.lng != null) {
        pts.push([Number(item.lat), Number(item.lng)]);
      }
    });

    if (pts.length > 1) {
      this._map.fitBounds(pts, { padding: [26, 26], maxZoom: 14 });
    } else {
      this._map.setView([coords.lat, coords.lng], 13);
    }
  }

  _updateMapMarkers() {
    if (!this._map || !this._markersLayer || !window.L) return;
    const L = window.L;
    this._syncMapTiles(L);
    this._markersLayer.clearLayers();
    this._markerByCode.clear();

    const coords = this._getActiveCoords();
    const radiusMeters = this._getRadiusKm() * 1000;

    if (this._tab === "search") {
      L.circle([coords.lat, coords.lng], {
        radius: radiusMeters,
        color: "#30444c",
        weight: 1.5,
        dashArray: "5 5",
        fillColor: "#e6b04b",
        fillOpacity: 0.08,
      }).addTo(this._markersLayer);

      L.circleMarker([coords.lat, coords.lng], {
        radius: 6,
        color: "#ffffff",
        weight: 2,
        fillColor: "#2563eb",
        fillOpacity: 1,
      })
        .bindPopup(`<b>${escapeHtml(coords.label)}</b>`)
        .addTo(this._markersLayer);
    }

    const items = this._getActiveItems();
    const pinIcon = L.divIcon({
      className: "cmh-leaflet-pin",
      html: `<div class="cmh-pin-shape"><span></span></div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 26],
      popupAnchor: [0, -24],
    });

    items.forEach((item, idx) => {
      if (item.lat == null || item.lng == null) return;
      const lat = Number(item.lat);
      const lng = Number(item.lng);

      const nav = buildNavigateAction(item);
      const infoHref = buildWebsiteHref(item);
      const distText = item.distance_km != null ? ` · ${item.distance_km} km` : "";
      const expText = item.expiry ? `JAKIM exp ${escapeHtml(item.expiry)}` : "";
      const popupHtml = `
        <div style="min-width:170px;font-family:inherit;">
          <div style="font-weight:700;font-size:13px;margin-bottom:3px;">${escapeHtml(cleanPremiseName(item.name))}</div>
          <div style="font-size:11px;opacity:0.75;margin-bottom:6px;">${expText}${escapeHtml(distText)}</div>
          <div style="display:flex;gap:10px;font-size:11px;font-weight:600;">
            <a href="${escapeHtml(infoHref)}" target="_blank" rel="noopener noreferrer">Info</a>
            <a href="${escapeHtml(nav.href)}" ${nav.external ? 'target="_blank" rel="noopener noreferrer"' : ""}>Navigate</a>
          </div>
        </div>
      `;

      const marker = L.marker([lat, lng], { icon: pinIcon })
        .bindPopup(popupHtml)
        .addTo(this._markersLayer);
      this._markerByCode.set(item.comp_code || String(idx), marker);
    });

    this._fitOrCenter(false);
  }

  _focusMarker(key) {
    const marker = this._markerByCode.get(key);
    if (!marker || !this._map) return;
    this._userInteracted = true;
    this._map.setView(marker.getLatLng(), 15, { animate: true });
    marker.openPopup();
    this.shadowRoot?.getElementById("cmh-map")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  _render() {
    if (!this.shadowRoot) return;
    if (!this._initialized) {
      this.shadowRoot.innerHTML = `
        <link rel="stylesheet" href="${STATIC_BASE}/leaflet.css" />
        <style>
          :host {
            --cmh-accent: #e6b04b;
            --cmh-teal: #30444c;
            --cmh-teal-dark: #182226;
            --cmh-map-height: 220px;
            --cmh-border: var(--divider-color, rgba(128, 128, 128, 0.22));
            --cmh-text: var(--primary-text-color, #1e293b);
            --cmh-muted: var(--secondary-text-color, #64748b);
            --cmh-soft: var(--secondary-background-color, rgba(48, 68, 76, 0.06));
            display: block;
          }
          ha-card {
            overflow: hidden;
          }
          .cmh-header {
            background: linear-gradient(135deg, var(--cmh-teal) 0%, var(--cmh-teal-dark) 100%);
            padding: 13px 15px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            color: #ffffff;
          }
          .cmh-brand {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
          }
          .cmh-logo-box {
            width: 36px;
            height: 36px;
            border-radius: 10px;
            background: #ffffff;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
          }
          .cmh-logo-svg {
            width: 21px;
            height: 21px;
            fill: var(--cmh-accent);
          }
          .cmh-sub {
            font-size: 10px;
            font-weight: 600;
            letter-spacing: 0.5px;
            text-transform: uppercase;
            opacity: 0.82;
          }
          .cmh-title {
            font-size: 16px;
            font-weight: 700;
            line-height: 1.2;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .cmh-pill {
            background: rgba(255, 255, 255, 0.94);
            color: #182226;
            font-size: 11px;
            font-weight: 700;
            padding: 4px 10px;
            border-radius: 999px;
            display: inline-flex;
            align-items: center;
            gap: 5px;
            white-space: nowrap;
          }
          .cmh-pill-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: var(--cmh-accent);
          }
          .cmh-controls {
            padding: 10px 14px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            border-bottom: 1px solid var(--cmh-border);
          }
          .cmh-pills-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            flex-wrap: wrap;
          }
          .cmh-entity-pills {
            display: flex;
            gap: 6px;
            flex-wrap: wrap;
          }
          .cmh-chip {
            font-size: 12px;
            font-weight: 600;
            padding: 4px 11px;
            border-radius: 999px;
            border: 1px solid var(--cmh-border);
            background: var(--cmh-soft);
            color: var(--cmh-muted);
            cursor: pointer;
          }
          .cmh-chip.active {
            background: var(--cmh-teal);
            border-color: var(--cmh-teal);
            color: #ffffff;
          }
          .cmh-chip.tab-new.active {
            background: var(--cmh-accent);
            border-color: var(--cmh-accent);
            color: #182226;
          }
          .cmh-search-row {
            display: flex;
            gap: 6px;
          }
          .cmh-input {
            flex: 1;
            min-width: 0;
            padding: 7px 11px;
            border-radius: 8px;
            border: 1px solid var(--cmh-border);
            background: var(--cmh-soft);
            color: var(--cmh-text);
            font-size: 13px;
            outline: none;
          }
          .cmh-input:focus {
            border-color: var(--cmh-accent);
          }
          .cmh-btn {
            padding: 0 14px;
            border-radius: 8px;
            border: none;
            background: var(--cmh-accent);
            color: #182226;
            font-weight: 700;
            font-size: 12px;
            cursor: pointer;
          }
          .cmh-map {
            height: var(--cmh-map-height);
            width: 100%;
            border-bottom: 1px solid var(--cmh-border);
            z-index: 1;
          }
          .cmh-pin-shape {
            width: 24px;
            height: 24px;
            border-radius: 50% 50% 50% 0;
            transform: rotate(-45deg);
            background: #30444c;
            border: 2px solid #ffffff;
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .cmh-pin-shape span {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: #e6b04b;
            transform: rotate(45deg);
          }
          .cmh-list {
            display: flex;
            flex-direction: column;
            max-height: 310px;
            overflow-y: auto;
          }
          .cmh-row {
            padding: 10px 14px;
            border-bottom: 1px solid var(--cmh-border);
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
          }
          .cmh-row-left {
            display: flex;
            align-items: center;
            gap: 9px;
            min-width: 0;
            flex: 1;
          }
          .cmh-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: #22c55e;
            flex-shrink: 0;
          }
          .cmh-dot.expired {
            background: #ef4444;
          }
          .cmh-row-text {
            min-width: 0;
          }
          .cmh-row-name {
            font-size: 13px;
            font-weight: 600;
            color: var(--cmh-text);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .cmh-row-meta {
            font-size: 11px;
            color: var(--cmh-muted);
            margin-top: 2px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .cmh-actions {
            display: flex;
            align-items: center;
            gap: 5px;
            flex-shrink: 0;
          }
          .cmh-act-info {
            width: 26px;
            height: 26px;
            border-radius: 7px;
            border: 1px solid var(--cmh-border);
            background: transparent;
            color: var(--cmh-muted);
            font-size: 12px;
            font-weight: 700;
            text-decoration: none;
            display: inline-flex;
            align-items: center;
            justify-content: center;
          }
          .cmh-act-map {
            padding: 5px 9px;
            border-radius: 7px;
            border: 1px solid var(--cmh-border);
            background: transparent;
            color: var(--cmh-text);
            font-size: 11px;
            font-weight: 600;
            cursor: pointer;
          }
          .cmh-act-nav {
            padding: 5px 10px;
            border-radius: 7px;
            border: none;
            background: var(--cmh-teal);
            color: #ffffff;
            font-size: 11px;
            font-weight: 700;
            text-decoration: none;
          }
          .cmh-empty {
            padding: 20px 14px;
            text-align: center;
            color: var(--cmh-muted);
            font-size: 13px;
          }
          .cmh-footer {
            padding: 8px 14px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 11px;
            color: var(--cmh-muted);
          }
          .cmh-footer a {
            color: var(--cmh-muted);
            text-decoration: underline;
          }
        </style>
        <ha-card>
          <div class="cmh-header" id="cmh-header">
            <div class="cmh-brand">
              <div class="cmh-logo-box">${CMH_LOGO_SVG}</div>
              <div>
                <div class="cmh-sub" id="cmh-sub">JAKIM HALAL</div>
                <div class="cmh-title" id="cmh-title">CariMakanHalal</div>
              </div>
            </div>
            <div class="cmh-pill" id="cmh-total-pill" style="display:none;">
              <span class="cmh-pill-dot"></span>
              <span id="cmh-total-text"></span>
            </div>
          </div>

          <div class="cmh-controls">
            <div class="cmh-pills-row">
              <div class="cmh-entity-pills" id="cmh-entity-pills"></div>
              <button class="cmh-chip tab-new" id="cmh-tab-new" type="button">New Places</button>
            </div>
            <form class="cmh-search-row" id="cmh-form">
              <input
                class="cmh-input"
                id="cmh-input"
                type="text"
                placeholder="Search halal food (kopi, nasi...)"
              />
              <button class="cmh-btn" type="submit">Cari</button>
            </form>
          </div>

          <div class="cmh-map" id="cmh-map"></div>
          <div class="cmh-list" id="cmh-list"></div>

          <div class="cmh-footer">
            <span id="cmh-status"></span>
            <a href="https://carimakanhalal.com/discover" target="_blank" rel="noopener noreferrer">Data: CariMakanHalal</a>
          </div>
        </ha-card>
      `;

      const form = this.shadowRoot.getElementById("cmh-form");
      const input = this.shadowRoot.getElementById("cmh-input");
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        this._tab = "search";
        this._runSearch(input.value);
      });

      this.shadowRoot.getElementById("cmh-tab-new").addEventListener("click", () => {
        this._tab = this._tab === "new" ? "search" : "new";
        this._userInteracted = false;
        this._updateDynamicParts();
      });

      this._initialized = true;
      this._initMap();
    }

    const header = this.shadowRoot.getElementById("cmh-header");
    if (header) header.style.display = this._config.show_header ? "flex" : "none";

    const mapEl = this.shadowRoot.getElementById("cmh-map");
    if (mapEl) mapEl.style.display = this._config.show_map ? "block" : "none";

    const titleEl = this.shadowRoot.getElementById("cmh-title");
    if (titleEl) titleEl.textContent = this._config.title || "CariMakanHalal";

    const inputEl = this.shadowRoot.getElementById("cmh-input");
    if (inputEl && inputEl.value !== this._query) inputEl.value = this._query;

    this._updateDynamicParts();
  }

  _updateDynamicParts() {
    if (!this.shadowRoot || !this._initialized) return;

    const coords = this._getActiveCoords();
    const subEl = this.shadowRoot.getElementById("cmh-sub");
    if (subEl) subEl.textContent = `JAKIM HALAL · ${coords.label}`;

    const totalPill = this.shadowRoot.getElementById("cmh-total-pill");
    const totalText = this.shadowRoot.getElementById("cmh-total-text");
    const total = this._getTotalPremises();
    if (totalPill && totalText) {
      if (total) {
        totalText.textContent = `${Number(total).toLocaleString()} Halal`;
        totalPill.style.display = "inline-flex";
      } else {
        totalPill.style.display = "none";
      }
    }

    const pillsEl = this.shadowRoot.getElementById("cmh-entity-pills");
    if (pillsEl) {
      const entities = this._getLocationEntities();
      pillsEl.innerHTML = entities
        .map(
          (ent) =>
            `<button class="cmh-chip ${this._tab === "search" && this._activeEntity === ent.id ? "active" : ""}" data-eid="${escapeHtml(ent.id)}" type="button">${escapeHtml(ent.label)}</button>`
        )
        .join("");
      pillsEl.querySelectorAll(".cmh-chip").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._activeEntity = btn.dataset.eid;
          this._tab = "search";
          this._userInteracted = false;
          if (this._query) {
            this._runSearch(this._query);
          } else {
            this._updateDynamicParts();
          }
        });
      });
    }

    const newTabBtn = this.shadowRoot.getElementById("cmh-tab-new");
    if (newTabBtn) {
      const newCount = this._getNewPlaces().length;
      newTabBtn.textContent = newCount ? `New Places (${newCount})` : "New Places";
      newTabBtn.classList.toggle("active", this._tab === "new");
    }

    const form = this.shadowRoot.getElementById("cmh-form");
    if (form) form.style.display = this._tab === "search" ? "flex" : "none";

    const listEl = this.shadowRoot.getElementById("cmh-list");
    const statusEl = this.shadowRoot.getElementById("cmh-status");
    if (!listEl || !statusEl) return;

    if (this._tab === "search" && this._loading) {
      listEl.innerHTML = `<div class="cmh-empty">Searching CariMakanHalal...</div>`;
      statusEl.textContent = "Searching...";
      return;
    }
    if (this._tab === "search" && this._error) {
      listEl.innerHTML = `<div class="cmh-empty">${escapeHtml(this._error)}</div>`;
      statusEl.textContent = "Error";
      return;
    }

    const items = this._getActiveItems();
    if (!items.length) {
      listEl.innerHTML = `<div class="cmh-empty">${
        this._tab === "new"
          ? "No recent outlets available yet."
          : this._query
            ? "No JAKIM-certified premises matched your search."
            : "Search a keyword above (e.g. kopi, nasi, subway)."
      }</div>`;
      statusEl.textContent = this._tab === "new" ? "0 new outlets" : "Ready";
      this._updateMapMarkers();
      return;
    }

    listEl.innerHTML = items.map((item, idx) => this._renderRow(item, idx)).join("");
    listEl.querySelectorAll(".cmh-act-map").forEach((btn) => {
      btn.addEventListener("click", () => this._focusMarker(btn.dataset.key));
    });

    if (this._tab === "search") {
      statusEl.textContent =
        this._totalMatches > items.length
          ? `Showing ${items.length} of ${this._totalMatches.toLocaleString()} matches`
          : `${items.length} result${items.length === 1 ? "" : "s"}`;
    } else {
      statusEl.textContent = `${items.length} latest outlets`;
    }

    this._updateMapMarkers();
  }

  _renderRow(item, idx) {
    const key = escapeHtml(item.comp_code || String(idx));
    const displayName = escapeHtml(cleanPremiseName(item.name));
    const fullName = escapeHtml(item.name || "");
    const parts = [];
    if (item.expiry) parts.push(`JAKIM exp ${item.expiry}`);
    if (item.distance_km != null) parts.push(`${item.distance_km} km`);
    else if (item.state) parts.push(item.state);

    const meta = escapeHtml(parts.join(" · "));
    const dotClass = item.is_expired ? "cmh-dot expired" : "cmh-dot";
    const infoHref = escapeHtml(buildWebsiteHref(item));

    let mapBtn = "";
    let navBtn = "";
    if (item.lat != null && item.lng != null) {
      if (this._config.show_map) {
        mapBtn = `<button class="cmh-act-map" data-key="${key}" type="button">Map</button>`;
      }
      const nav = buildNavigateAction(item);
      const target = nav.external ? 'target="_blank" rel="noopener noreferrer"' : "";
      navBtn = `<a class="cmh-act-nav" href="${escapeHtml(nav.href)}" ${target}>Navigate</a>`;
    }

    return `
      <div class="cmh-row">
        <div class="cmh-row-left">
          <span class="${dotClass}"></span>
          <div class="cmh-row-text">
            <div class="cmh-row-name" title="${fullName}">${displayName}</div>
            <div class="cmh-row-meta">${meta}</div>
          </div>
        </div>
        <div class="cmh-actions">
          <a class="cmh-act-info" href="${infoHref}" target="_blank" rel="noopener noreferrer" title="View on CariMakanHalal">i</a>
          ${mapBtn}
          ${navBtn}
        </div>
      </div>
    `;
  }
}

class CariMakanHalalCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = { ...config };
    this._draw();
  }

  set hass(hass) {
    this._hass = hass;
    this._draw();
  }

  _draw() {
    if (!this._hass || !this._config) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) =>
        ({
          title: "Heading label",
          entity: "Location (blank = current user, fallback Home)",
          default_query: "Default search keyword (optional)",
          max_results: "Max results",
          show_header: "Show header banner",
          show_map: "Show interactive map",
          map_height: "Map height (px)",
          dark_tiles: "Map style",
          accent_color: "Accent color (optional)",
        })[s.name] || s.name;

      this._form.addEventListener("value-changed", (ev) => {
        const v = { ...ev.detail.value };
        if (!v.entity) delete v.entity;
        if (!v.default_query) delete v.default_query;
        if (!v.accent_color) delete v.accent_color;
        this._config = v;
        this.dispatchEvent(
          new CustomEvent("config-changed", {
            detail: { config: this._config },
            bubbles: true,
            composed: true,
          })
        );
      });
      this.appendChild(this._form);
    }

    this._form.hass = this._hass;
    this._form.data = {
      title: "CariMakanHalal",
      entity: "",
      default_query: "",
      max_results: 8,
      show_header: true,
      show_map: true,
      map_height: 220,
      dark_tiles: "auto",
      accent_color: "",
      ...this._config,
    };
    this._form.schema = [
      { name: "title", selector: { text: {} } },
      { name: "entity", selector: { entity: { domain: ["zone", "person"] } } },
      { name: "default_query", selector: { text: {} } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "show_header", selector: { boolean: {} } },
          { name: "show_map", selector: { boolean: {} } },
          {
            name: "max_results",
            selector: { number: { min: 1, max: 25, step: 1, mode: "box" } },
          },
          {
            name: "map_height",
            selector: { number: { min: 150, max: 500, step: 10, mode: "box" } },
          },
          {
            name: "dark_tiles",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  { value: "auto", label: "Follow theme" },
                  { value: "true", label: "Always dark" },
                  { value: "false", label: "Always light" },
                ],
              },
            },
          },
          { name: "accent_color", selector: { text: {} } },
        ],
      },
    ];
  }
}

if (!customElements.get("carimakanhalal-card")) {
  customElements.define("carimakanhalal-card", CariMakanHalalCard);
}
if (!customElements.get("carimakanhalal-card-editor")) {
  customElements.define("carimakanhalal-card-editor", CariMakanHalalCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "carimakanhalal-card")) {
  window.customCards.push({
    type: "carimakanhalal-card",
    name: "CariMakanHalal Card",
    description: "Interactive map & search for JAKIM-certified halal food premises.",
    preview: true,
    documentationURL: "https://github.com/zubir2k/homeassistant-carimakanhalal",
  });
}

console.info(
  `%c CARIMAKANHALAL-CARD %c v${CARD_VERSION} `,
  "color:#182226;background:#e6b04b;font-weight:700;padding:2px 6px;border-radius:4px 0 0 4px;",
  "color:#e6b04b;background:#30444c;font-weight:700;padding:2px 6px;border-radius:0 4px 4px 0;"
);
