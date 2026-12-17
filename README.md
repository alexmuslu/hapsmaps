# Haps Maps

*Don't miss anymore.*

Interactive 3D map of Auckland CBD businesses. Click a building to see the
businesses inside it, filter the city by category, and share a link to any
business.

- Production: [haps.co.nz](https://haps.co.nz)
- Development: [dev.haps.co.nz](https://dev.haps.co.nz)

Haps Maps is a non-commercial portfolio project. The long-term goal is a business
insight service built on its own, historical copy of open data.

## Features

- Dark 3D map of Auckland CBD with every building extruded to its real height
- Click a building: it is highlighted and a panel lists the businesses inside
- Category chips and a category search colour the matching buildings; buildings
  with many kinds of business get a gradient sized by each group's share
- Every business has its own page (`haps.co.nz/<name>-<category>`) with share
  card metadata; opening the link opens the map with that business selected
- Browser back and forward move between selections

## Architecture

```mermaid
flowchart LR
  overture[(Overture Maps<br/>Places)] -->|DuckDB bbox query| etl[ETL<br/>Python + DuckDB]
  etl -->|full archive per release| archive[(data/overture/full)]
  etl -->|pins GeoJSON with slugs and groups| build[Astro build]
  build -->|static pages + data| worker[Cloudflare Worker<br/>static assets]
  tiles[(OpenFreeMap<br/>vector tiles)] --> browser[Browser<br/>MapLibre GL JS]
  worker --> browser
```

- **ETL** (`etl/`): reads Overture places for the configured region
  (`config/regions.toml`) straight from cloud storage with DuckDB, keeps the full
  record of every release, filters by confidence and builds the pin file with
  stable slugs and category groups.
- **Web** (`web/`): Astro generates one static page per business; the map is
  plain JavaScript on MapLibre GL JS with OpenFreeMap tiles.
- **Infrastructure** (`infra/`): Terraform owns the Cloudflare Workers and their
  custom domains; Terraform state lives in Azure Storage (New Zealand North)
  with Entra ID auth only. wrangler uploads the code.
- **CI/CD** (`.github/workflows/deploy.yml`): GitHub Actions runs the tests,
  the ETL with a pinned Overture release, the build, Terraform and wrangler,
  then a smoke test. Azure access uses OIDC, no stored passwords.

## Releases and environments

| Level | Format | Runs on |
| --- | --- | --- |
| Version | `vX.Y.0` | production, after merging the version branch into `main` |
| Step | `vX.Y.Z.0` | development, when the step's git tag is pushed |
| Sub-step | `vX.Y.Z.D` | local only; pushes to the version branch run the tests |

## Tech stack

| Area | Choice |
| --- | --- |
| Map | MapLibre GL JS, OpenFreeMap vector tiles (Dark style) |
| Places data | Overture Maps Places |
| ETL | Python 3.12, DuckDB, pandas, pandera |
| Frontend | Astro (static output), plain JavaScript |
| Brand assets | `web/scripts/brand_assets.py` (Pillow) draws the icon, favicons and manifest; `web/public/og.png` is a screenshot of the live map |
| Hosting | Cloudflare Workers static assets |
| Infrastructure | Terraform (Cloudflare provider, azurerm backend) |
| CI/CD | GitHub Actions, OIDC to Azure, Dependabot |
| Tests | pytest, Vitest |

## Repository layout

```
config/       region bounding boxes and the pinned Overture release
etl/          Python ETL package (hapsmaps) and tests
web/          Astro site, map scripts and tests
infra/        Terraform and the one-time Azure/GitHub bootstrap script
.devcontainer the development image (Python, Node, Terraform)
```

## Local development

Everything runs inside the dev container; nothing is installed on the host.

```bash
docker build -t hapsmaps-dev -f .devcontainer/Dockerfile .
docker run --rm -it -v "$PWD":/workspaces/hapsmaps -p 4321:4321 hapsmaps-dev bash

cd etl && python -m hapsmaps.overture && python -m hapsmaps.pins && python -m pytest -q
cd ../web && npm ci && npm test && npm run dev
```

The map is then served at http://localhost:4321. Data files stay out of the
repository (`data/`, `web/public/data/`).

## Operations

- The Overture release is pinned in `config/regions.toml`. Overture keeps only
  the last few releases online, so the pin must move forward before the pinned
  release is removed; slugs can change when it does.
- The Cloudflare API token used by CI expires every year and is rotated in
  GitHub Secrets (`CLOUDFLARE_API_TOKEN`).
- Cloudflare Web Analytics (cookieless, no consent banner) is enabled once in the Cloudflare dashboard with automatic setup for `haps.co.nz`; it is not managed by Terraform so the CI token does not need account settings permissions.
- HTTP is redirected to HTTPS with the zone setting Always Use HTTPS, enabled once in the Cloudflare dashboard.
- `infra/bootstrap.sh` creates the Terraform state storage, the GitHub OIDC
  identity and the GitHub environments. It is safe to run again.

## Data and attribution

- Map tiles: [OpenFreeMap](https://openfreemap.org) © [OpenMapTiles](https://openmaptiles.org),
  data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL)
- Places: © [Overture Maps Foundation](https://overturemaps.org), Places theme.
  Each record carries the license of its source:
  [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/), Apache 2.0
  (Foursquare) or CC0 1.0. See the
  [Overture attribution page](https://docs.overturemaps.org/attribution/#places).
- Map rendering: [MapLibre GL JS](https://maplibre.org) (BSD-3-Clause)

## License

Source-available under the
[PolyForm Noncommercial License 1.0.0](LICENSE). Commercial use is not
permitted. Contributions require agreeing to the [CLA](CLA.md).
