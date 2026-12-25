![CariMakanHalal](custom_components/carimakanhalal/brand/logo.png)

[![GitHub Repo stars](https://raw.githubusercontent.com/zubir2k/homeassistant-carimakanhalal/badges/stars.svg)](https://github.com/zubir2k/homeassistant-carimakanhalal/stargazers)
[![hacs_badge](https://raw.githubusercontent.com/zubir2k/homeassistant-carimakanhalal/badges/hacs-default.svg)](https://github.com/hacs/default)
[![hacs_badge](https://raw.githubusercontent.com/zubir2k/homeassistant-carimakanhalal/badges/hacs-integration.svg)](https://github.com/hacs/integration)
[![Download Count](https://raw.githubusercontent.com/zubir2k/homeassistant-carimakanhalal/badges/installs.svg)](https://analytics.home-assistant.io/)
[![Buy](https://raw.githubusercontent.com/zubir2k/homeassistant-carimakanhalal/badges/belanja-coffee.svg)](https://zubirco.de/buymecoffee)
[![GitHub Release](https://raw.githubusercontent.com/zubir2k/homeassistant-carimakanhalal/badges/release.svg)](https://github.com/zubir2k/homeassistant-carimakanhalal/releases/)

> [!Note]
> Requires Home Assistant 2024.11 or newer. On Home Assistant 2026.11+ it installs from **Settings > Marketplace**.

**CariMakanHalal** brings Malaysia's JAKIM-certified halal food directory from [carimakanhalal.com](https://carimakanhalal.com/discover) into Home Assistant, built for travellers with per-person GPS sensors, search service actions, and an interactive map card.

## Features

- **Per-Person Traveller Sensors** (`sensor.carimakanhalal_<person>_nearby`): Automatically tracks every `person.*` entity with GPS coordinates (and `sensor.carimakanhalal_home_nearby` for `zone.home`), computing nearby certified halal points locally within your configured radius.
- **Total Certified Premises Sensor** (`sensor.carimakanhalal_total_premises`): Tracks total JAKIM-certified halal food premises nationwide, Peninsular vs. East Malaysia counts, covered states, and dataset revision.
- **New Halal Places Sensor** (`sensor.carimakanhalal_new_places`): Tracks recently certified/updated outlets with brand, state, address, certificate expiry, and coordinates.
- **Service Actions**:
  - `carimakanhalal.search`: Search JAKIM-certified halal premises by keyword (e.g., `kopi`, `nasi`, `subway`) around any `person.*`, `zone.*`, or explicit GPS coordinates.
  - `carimakanhalal.get_new_places`: Retrieve recently certified halal outlets, optionally filtered by Malaysian state.
- **Bundled Interactive Map Card** (`custom:carimakanhalal-card`):
  - Defaults to the **currently logged-in user's `person.*`** entity with a quick-switch pill to `Home`.
  - **Unfiltered view** plots all nearby points with **category-specific amber pins** (`kopi`, `ayam`, `burger`, `pizza`, `nasi`, `roti-pastri`, `kedai-serbaneka`, etc.) and lazy-loads outlet details when tapped.
  - **Live keyword search** with **All** reset, **`i` (Info → `carimakanhalal.com`)**, **`Map`** focus, and device-aware **`Navigate`** (`maps://` on iOS, `geo:` on Android, `carimakanhalal.com` on desktop).
  - Includes a **Visual Card Editor** (`ha-form`) in the Lovelace UI.
- **Privacy-First Design**: Background polling filters nearby points locally without sending your GPS. See [PRIVACY.md](PRIVACY.md) for full details.

## Installation

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=zubir2k&repository=homeassistant-carimakanhalal&category=integration)

1. Open **HACS** (or **Settings > Marketplace** on Home Assistant 2026.11+) and search for **CariMakanHalal** (or click the button above; if it doesn't appear yet, add `https://github.com/zubir2k/homeassistant-carimakanhalal` as a custom repository of type **Integration** as a fallback).
2. Download **CariMakanHalal** and restart Home Assistant.

### Manual Installation

Copy the `custom_components/carimakanhalal` folder into your Home Assistant `config/custom_components/` directory and restart Home Assistant.

## Setup

[![Open your Home Assistant instance and start setting up a new integration.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=carimakanhalal)

1. Go to **Settings > Devices & services > Add integration** (or click the button above).
2. Search for **CariMakanHalal**.
3. Configure your nearby search radius (`km`), maximum results in attributes, and optional default search keyword.
4. Click **Submit**. You can adjust these settings anytime via **Configure**.

## Dashboard Card

The integration automatically registers `/carimakanhalal_static/carimakanhalal-card.js`. Add **CariMakanHalal Card** from the Lovelace card picker (with full visual UI settings) or via YAML:

```yaml
type: custom:carimakanhalal-card
title: CariMakanHalal
max_results: 8
show_header: true
show_map: true
map_height: 220
dark_tiles: auto
```
![CariMakanHalal Card Preview](screenshots/card-preview.png)

## Example Automation

```yaml
alias: Notify on New Halal Places in Selangor
triggers:
  - trigger: state
    entity_id: sensor.carimakanhalal_new_places
actions:
  - action: carimakanhalal.get_new_places
    data:
      state: Selangor
      limit: 5
    response_variable: new_halal
  - action: notify.mobile_app_phone
    data:
      title: "New JAKIM Halal Places ({{ new_halal.count }})"
      message: >
        {% for item in new_halal.outlets %}
        - {{ item.name }} ({{ item.state }})
        {% endfor %}
```

## 🗑️ Removal

1. Go to **Settings > Devices & services**, open **CariMakanHalal**, click the three-dot menu, and select **Delete**.
2. Remove **CariMakanHalal** from HACS / **Settings > Marketplace** (or delete `custom_components/carimakanhalal`).
3. Restart Home Assistant.

## 🎖️ Credits & Attribution

- **CariMakanHalal Platform**: Created and maintained by **[Firdaus Puzi](https://github.com/frdspuzi)** - [carimakanhalal.com](https://carimakanhalal.com/)
- **Halal Certification Data**: Sourced from JAKIM's Halal Certification Directory (MYeHALAL) as indexed by CariMakanHalal.

## 📢 Join us

Join the Malaysian smart home community at [Home Assistant Malaysia](https://www.facebook.com/groups/homeassistantmalaysia).

## 📄 License

This project is licensed under the [MIT License](LICENSE).
