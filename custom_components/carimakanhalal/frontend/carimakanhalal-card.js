const CARD_VERSION = "0.1.1";

const CMH_LOGO_SVG = `
<svg viewBox="0 0 256 256" aria-hidden="true" class="cmh-logo-svg">
  <g transform="translate(15 0)">
    <path d="M196.2 206.6 A104 104 0 1 1 196.2 49.4 L163.4 87.3 A54 54 0 1 0 163.4 168.7 Z"/>
    <circle cx="168" cy="128" r="28"/>
  </g>
</svg>`;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

class CariMakanHalalCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._tab = "search";
    this._query = "";
    this._loading = false;
    this._error = "";
    this._searchResults = null;
    this._totalMatches = 0;
    this._initialized = false;
  }

  static getStubConfig() {
    return {
      title: "CariMakanHalal",
      entity: "zone.home",
      default_query: "kopi",
      max_results: 8,
    };
  }

  setConfig(config) {
    if (!config || typeof config !== "object") {
      throw new Error("Invalid configuration");
    }
    this._config = {
      title: config.title || "CariMakanHalal",
      entity: config.entity || "zone.home",
      default_query: config.default_query || "",
      max_results: Number(config.max_results) > 0 ? Number(config.max_results) : 8,
      accent_color: config.accent_color || "",
      show_header: config.show_header !== false,
    };

    if (
      this._config.accent_color &&
      typeof CSS !== "undefined" &&
      CSS.supports("color", this._config.accent_color)
    ) {
      this.style.setProperty("--cmh-accent", this._config.accent_color);
    } else {
      this.style.removeProperty("--cmh-accent");
    }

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
    if (firstSet && this._query && this._searchResults === null) {
      this._runSearch(this._query);
    }
    this._updateDynamicParts();
  }

  getCardSize() {
    return 5;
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
        entity_id: this._config.entity || "zone.home",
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

  _getHomeNearbyPlaces() {
    const entity = this._getEntityState("sensor.carimakanhalal_home_nearby");
    return entity?.attributes?.places || [];
  }

  _render() {
    if (!this.shadowRoot) return;
    if (!this._initialized) {
      this.shadowRoot.innerHTML = `
        <style>
          :host {
            --cmh-accent: #e6b04b;
            --cmh-teal: #30444c;
            --cmh-bg-soft: var(--secondary-background-color, rgba(48, 68, 76, 0.08));
            --cmh-border: var(--divider-color, rgba(128, 128, 128, 0.2));
            --cmh-text: var(--primary-text-color, #212121);
            --cmh-muted: var(--secondary-text-color, #727272);
            display: block;
          }
          ha-card {
            overflow: hidden;
          }
          .cmh-wrap {
            padding: 16px;
            display: flex;
            flex-direction: column;
            gap: 12px;
          }
          .cmh-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
          }
          .cmh-brand {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
          }
          .cmh-logo-box {
            width: 34px;
            height: 34px;
            border-radius: 10px;
            background: var(--cmh-teal);
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
          }
          .cmh-logo-svg {
            width: 22px;
            height: 22px;
            fill: var(--cmh-accent);
          }
          .cmh-title-group {
            display: flex;
            flex-direction: column;
            min-width: 0;
          }
          .cmh-title {
            font-size: 16px;
            font-weight: 700;
            color: var(--cmh-text);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .cmh-subtitle {
            font-size: 12px;
            color: var(--cmh-muted);
          }
          .cmh-pill {
            font-size: 11px;
            font-weight: 600;
            padding: 4px 10px;
            border-radius: 999px;
            background: color-mix(in srgb, var(--cmh-accent) 18%, transparent);
            color: var(--cmh-text);
            border: 1px solid color-mix(in srgb, var(--cmh-accent) 45%, transparent);
            white-space: nowrap;
          }
          .cmh-search-row {
            display: flex;
            gap: 8px;
          }
          .cmh-input {
            flex: 1;
            min-width: 0;
            padding: 9px 12px;
            border-radius: 10px;
            border: 1px solid var(--cmh-border);
            background: var(--cmh-bg-soft);
            color: var(--cmh-text);
            font-size: 14px;
            outline: none;
          }
          .cmh-input:focus {
            border-color: var(--cmh-accent);
          }
          .cmh-btn {
            padding: 0 14px;
            border-radius: 10px;
            border: none;
            background: var(--cmh-accent);
            color: #182226;
            font-weight: 700;
            font-size: 13px;
            cursor: pointer;
          }
          .cmh-btn:hover {
            filter: brightness(1.05);
          }
          .cmh-tabs {
            display: flex;
            gap: 6px;
          }
          .cmh-tab {
            flex: 1;
            padding: 7px 10px;
            border-radius: 8px;
            border: 1px solid var(--cmh-border);
            background: transparent;
            color: var(--cmh-muted);
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
          }
          .cmh-tab.active {
            background: color-mix(in srgb, var(--cmh-accent) 20%, transparent);
            border-color: var(--cmh-accent);
            color: var(--cmh-text);
          }
          .cmh-list {
            display: flex;
            flex-direction: column;
            gap: 8px;
            max-height: 380px;
            overflow-y: auto;
          }
          .cmh-item {
            padding: 10px 12px;
            border-radius: 10px;
            border: 1px solid var(--cmh-border);
            background: var(--cmh-bg-soft);
            display: flex;
            flex-direction: column;
            gap: 4px;
          }
          .cmh-item-top {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 8px;
          }
          .cmh-item-name {
            font-size: 13px;
            font-weight: 700;
            color: var(--cmh-text);
            line-height: 1.3;
          }
          .cmh-dist {
            font-size: 11px;
            font-weight: 700;
            color: var(--cmh-accent);
            white-space: nowrap;
          }
          .cmh-addr {
            font-size: 12px;
            color: var(--cmh-muted);
            line-height: 1.35;
          }
          .cmh-meta {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            margin-top: 2px;
          }
          .cmh-badges {
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
          }
          .cmh-badge {
            font-size: 10px;
            font-weight: 600;
            padding: 2px 7px;
            border-radius: 6px;
            background: rgba(128, 128, 128, 0.14);
            color: var(--cmh-text);
          }
          .cmh-badge.valid {
            background: rgba(46, 160, 67, 0.16);
            color: #2ea043;
          }
          .cmh-badge.expired {
            background: rgba(248, 81, 73, 0.16);
            color: #f85149;
          }
          .cmh-links {
            display: flex;
            gap: 8px;
            font-size: 11px;
          }
          .cmh-link {
            color: var(--cmh-accent);
            text-decoration: none;
            font-weight: 600;
          }
          .cmh-empty {
            padding: 18px 10px;
            text-align: center;
            color: var(--cmh-muted);
            font-size: 13px;
          }
          .cmh-footer {
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 11px;
            color: var(--cmh-muted);
            padding-top: 2px;
          }
          .cmh-footer a {
            color: var(--cmh-muted);
            text-decoration: none;
          }
        </style>
        <ha-card>
          <div class="cmh-wrap">
            <div class="cmh-header" id="cmh-header">
              <div class="cmh-brand">
                <div class="cmh-logo-box">${CMH_LOGO_SVG}</div>
                <div class="cmh-title-group">
                  <div class="cmh-title" id="cmh-title">CariMakanHalal</div>
                  <div class="cmh-subtitle">JAKIM-certified halal food</div>
                </div>
              </div>
              <div class="cmh-pill" id="cmh-total-pill" style="display:none;"></div>
            </div>

            <div class="cmh-tabs">
              <button class="cmh-tab active" data-tab="search" type="button">Search Nearby</button>
              <button class="cmh-tab" data-tab="new" type="button">New Halal Places</button>
            </div>

            <form class="cmh-search-row" id="cmh-form">
              <input
                class="cmh-input"
                id="cmh-input"
                type="text"
                placeholder="Search halal food (e.g. kopi, nasi, subway)..."
              />
              <button class="cmh-btn" type="submit">Cari</button>
            </form>

            <div class="cmh-list" id="cmh-list"></div>

            <div class="cmh-footer">
              <span id="cmh-status"></span>
              <a href="https://carimakanhalal.com/discover" target="_blank" rel="noopener noreferrer">carimakanhalal.com</a>
            </div>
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

      this.shadowRoot.querySelectorAll(".cmh-tab").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._tab = btn.dataset.tab;
          this._updateDynamicParts();
        });
      });

      this._initialized = true;
    }

    const header = this.shadowRoot.getElementById("cmh-header");
    if (header) {
      header.style.display = this._config.show_header ? "flex" : "none";
    }
    const titleEl = this.shadowRoot.getElementById("cmh-title");
    if (titleEl) {
      titleEl.textContent = this._config.title || "CariMakanHalal";
    }
    const inputEl = this.shadowRoot.getElementById("cmh-input");
    if (inputEl && inputEl.value !== this._query) {
      inputEl.value = this._query;
    }

    this._updateDynamicParts();
  }

  _updateDynamicParts() {
    if (!this.shadowRoot || !this._initialized) return;

    const totalPill = this.shadowRoot.getElementById("cmh-total-pill");
    const total = this._getTotalPremises();
    if (totalPill) {
      if (total) {
        totalPill.textContent = `${Number(total).toLocaleString()} certified`;
        totalPill.style.display = "inline-block";
      } else {
        totalPill.style.display = "none";
      }
    }

    this.shadowRoot.querySelectorAll(".cmh-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === this._tab);
    });

    const form = this.shadowRoot.getElementById("cmh-form");
    if (form) {
      form.style.display = this._tab === "search" ? "flex" : "none";
    }

    const listEl = this.shadowRoot.getElementById("cmh-list");
    const statusEl = this.shadowRoot.getElementById("cmh-status");
    if (!listEl || !statusEl) return;

    if (this._tab === "search") {
      if (this._loading) {
        listEl.innerHTML = `<div class="cmh-empty">Searching CariMakanHalal...</div>`;
        statusEl.textContent = "Searching...";
        return;
      }
      if (this._error) {
        listEl.innerHTML = `<div class="cmh-empty">${escapeHtml(this._error)}</div>`;
        statusEl.textContent = "Error";
        return;
      }
      const items =
        this._searchResults !== null ? this._searchResults : this._getHomeNearbyPlaces();
      if (!items.length) {
        listEl.innerHTML = `<div class="cmh-empty">${
          this._query
            ? "No JAKIM-certified premises matched your search."
            : "Enter a keyword above to search nearby halal places."
        }</div>`;
        statusEl.textContent = this._query ? "0 matches" : "Ready";
        return;
      }
      listEl.innerHTML = items.map((item) => this._renderItem(item)).join("");
      statusEl.textContent =
        this._totalMatches > items.length
          ? `Showing ${items.length} of ${this._totalMatches.toLocaleString()} matches`
          : `${items.length} result${items.length === 1 ? "" : "s"}`;
    } else {
      const outlets = this._getNewPlaces().slice(0, this._config.max_results || 8);
      if (!outlets.length) {
        listEl.innerHTML = `<div class="cmh-empty">No recent outlets available yet.</div>`;
        statusEl.textContent = "0 new outlets";
        return;
      }
      listEl.innerHTML = outlets.map((item) => this._renderItem(item)).join("");
      statusEl.textContent = `${outlets.length} latest outlets`;
    }
  }

  _renderItem(item) {
    const name = escapeHtml(item.name || "Unknown");
    const address = escapeHtml(item.address || item.state || "");
    const dist =
      item.distance_km !== undefined && item.distance_km !== null
        ? `${item.distance_km} km`
        : "";
    const expiry = item.expiry ? `JAKIM exp ${escapeHtml(item.expiry)}` : "";
    const expiryClass = item.is_expired ? "expired" : "valid";
    const stateBadge = item.state ? `<span class="cmh-badge">${escapeHtml(item.state)}</span>` : "";
    const expBadge = expiry ? `<span class="cmh-badge ${expiryClass}">${expiry}</span>` : "";
    const tags = Array.isArray(item.menu_tags)
      ? item.menu_tags
          .slice(0, 2)
          .map((t) => `<span class="cmh-badge">${escapeHtml(t)}</span>`)
          .join("")
      : "";

    let links = "";
    if (item.lat != null && item.lng != null) {
      const ua = navigator.userAgent || "";
      const isIOS = /iPhone|iPad|iPod/i.test(ua);
      const isAndroid = /Android/i.test(ua);
      const lat = encodeURIComponent(item.lat);
      const lng = encodeURIComponent(item.lng);
      const labelName = encodeURIComponent(item.name || "Halal Food");

      let href = `https://carimakanhalal.com/discover?q=${encodeURIComponent(item.name || item.brand || "")}`;
      let linkText = "CariMakanHalal";
      let targetAttrs = 'target="_blank" rel="noopener noreferrer"';

      if (isIOS) {
        href = `maps://?daddr=${lat},${lng}&q=${labelName}`;
        linkText = "Navigate";
        targetAttrs = "";
      } else if (isAndroid) {
        href = `geo:${lat},${lng}?q=${lat},${lng}(${labelName})`;
        linkText = "Navigate";
        targetAttrs = "";
      }

      links = `
        <div class="cmh-links">
          <a class="cmh-link" href="${escapeHtml(href)}" ${targetAttrs}>${linkText}</a>
        </div>
      `;
    }

    return `
      <div class="cmh-item">
        <div class="cmh-item-top">
          <div class="cmh-item-name">${name}</div>
          ${dist ? `<div class="cmh-dist">${escapeHtml(dist)}</div>` : ""}
        </div>
        ${address ? `<div class="cmh-addr">${address}</div>` : ""}
        <div class="cmh-meta">
          <div class="cmh-badges">
            ${stateBadge}
            ${expBadge}
            ${tags}
          </div>
          ${links}
        </div>
      </div>
    `;
  }
}

if (!customElements.get("carimakanhalal-card")) {
  customElements.define("carimakanhalal-card", CariMakanHalalCard);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "carimakanhalal-card")) {
  window.customCards.push({
    type: "carimakanhalal-card",
    name: "CariMakanHalal Card",
    description: "Search JAKIM-certified halal food premises and view newly certified outlets.",
    preview: true,
  });
}

console.info(
  `%c CARIMAKANHALAL-CARD %c v${CARD_VERSION} `,
  "color:#182226;background:#e6b04b;font-weight:700;padding:2px 6px;border-radius:4px 0 0 4px;",
  "color:#e6b04b;background:#30444c;font-weight:700;padding:2px 6px;border-radius:0 4px 4px 0;"
);
