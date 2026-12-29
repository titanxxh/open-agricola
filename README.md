[![Open Agricola — play together, make it your own](docs/assets/social-preview.png)](https://open-agricola.titanxxh.com/)

# Open Agricola

[English](README.md) | [中文](README_zh.md)

Open Agricola aims to support every Agricola expansion. Currently supported:
- All 1,392 cards from Revised Edition decks A–H
- Parent Cards
- Through the Seasons
- Farmers of the Moor

The project also aims to provide solid infrastructure for players to create new expansions through the Card Workshop.

> Fun fact: All code in this repository has been produced by AI agents so far.

[![CI](https://github.com/titanxxh/open-agricola/actions/workflows/ci.yml/badge.svg)](https://github.com/titanxxh/open-agricola/actions)
[![Pages Deploy](https://github.com/titanxxh/open-agricola/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/titanxxh/open-agricola/actions/workflows/deploy-pages.yml)
[![License: Apache 2.0](https://img.shields.io/github/license/titanxxh/open-agricola)](LICENSE)
[![Live Demo](https://img.shields.io/badge/demo-live-success)](https://open-agricola.titanxxh.com/)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20Me-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/titanxxh)
[![Afdian](https://img.shields.io/badge/Afdian-Support%20titanxxh-946ce6)](https://afdian.com/a/titanxxh)

> **Disclaimer**: Open Agricola is a fan-made implementation. Agricola © Uwe Rosenberg / Lookout Spiele / Z-Man Games. This project is not affiliated with or endorsed by the rights holders. The card text of the Special Edition expansion decks (F, G and H) is used with the publisher Awaken Realms' permission, given by email, for non-commercial use; see [NOTICE](NOTICE).

## Features

- Server-authoritative gameplay with real-time multiplayer synchronization over WebSocket
- **Redrawn, living action boards** — Switch between three illustrated styles (Meadow, Valley and Village). Animated scenery brings the action spaces to life, and the animation can be turned off
- Solo games, rooms for 2–6 players, and hotseat play on one device
- Revised deck selection, simultaneous drafting, and the Community Deck of merged Workshop cards
- Card encyclopedia, also available during a game
- Step-by-step replays, public for 7 days after a game ends
- **LLM-Assisted Card Design** — Design custom cards with an LLM in the browser and automatically generate Agricola-style artwork and **implementation code**; configure the GitHub integration to submit PRs directly from the Workshop

## Live Demo

https://open-agricola.titanxxh.com/

![Open Agricola gameplay on the Village board](docs/assets/gameplay-screenshot.webp)

The three board styles, from left to right: Meadow, Valley and Village.

![Action board in the Meadow, Valley and Village styles](docs/assets/board-styles.webp)

## Quick Start

Prerequisites: Node.js 24.15 or newer (the Node 25 line is not supported; see `engines`), and pnpm. The pnpm version is pinned by the `packageManager` field in `package.json`. Native dependencies such as `canvas` are compiled against the Node ABI, so an older runtime causes a `NODE_MODULE_VERSION` mismatch.

The `canvas` package is built from source and requires the following system libraries and build tools before running `pnpm install`:

```bash
# Debian / Ubuntu
sudo apt-get install -y build-essential pkg-config python3 \
  libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev libpixman-1-dev

# macOS
brew install pkg-config cairo pango libpng jpeg giflib librsvg pixman
```

Docker Engine with Compose is also required. The launcher prepares persistent local PostgreSQL and private S3 storage automatically; no external service account is needed. Use `./restart-local.sh --instances 2` for two application processes on the same host. `pnpm run verify` gives browser tests isolated database/resource namespaces and ports. External endpoints require a data migration and validation; see [deployment](docs/HOW_TO_DEPLOY.md).

```bash
pnpm install
./restart-local.sh    # Start the backend (5175) and frontend (5173) on 127.0.0.1
./restart-local.sh --intranet   # Same, but bind to the LAN IP so other machines can connect
./restart-local.sh --preview --tailscale   # Serve a preview on the Tailscale IPv4 printed by the launcher
```

Common verification commands:

```bash
pnpm test:fast
pnpm run lint
pnpm run build
```

CI selects checks from the complete PR or main change set. Use `pnpm verify focus <file.test.ts>` for local debugging. `pnpm verify prepush` remains an optional complete fast and lint run. Releases require a complete verification receipt for a fixed candidate SHA; see the [release evidence contract](docs/HOW_TO_DEPLOY.md#release-evidence-contract). See [CI operations](docs/operations/ci-checks.md) for scope rules and commands.

## URL Parameters

| Parameter | Description |
|---|---|
| `player=p1` / `player=p2` | Lock the view to a specific player |
| `transport=ws` | Enable real-time synchronization over WebSocket |
| `room=<id>` | Join a specific room |
| `maxPlayers=1..6` | Set the player count when creating a WebSocket room; `1` starts a solo game |
| `soloHandMode=choose-7` | Choose the starting hand in a solo game instead of a random deal |
| `hotseat=1` | Create a hotseat game on one device |
| `deckIds=A,B,F` | Limit the deal to the listed Revised Edition decks (`A`–`H`) when creating a WebSocket room |
| `draftMode=simultaneous` | Enable simultaneous drafting when creating a WebSocket room |
| `draftPoolSize=7..10` | Set the pool size for each card type in the draft |
| `enableCommunityDeck=true` | Include the Community Deck when creating a WebSocket room |
| `enableParentCards=true` | Enable Parent Cards when creating a WebSocket room |
| `draftParents=false` | Deal Parent Cards at random instead of letting players choose |
| `enableThroughTheSeasons=true` | Enable Through the Seasons when creating a WebSocket room |
| `enableFarmersOfTheMoor=true` | Enable Farmers of the Moor when creating a WebSocket room |
| `enableMoorBalanceRules=true` | Enable the Moor balance rules; requires `enableFarmersOfTheMoor=true` |
| `allowIncompleteFarmersOfTheMoorMinorDeal=true` | Allow the game to start with an incomplete Farmers of the Moor minor improvement pool |
| `enableSnakeOpening=true` | Enable the snake opening when creating a WebSocket room |
| `devMode=1` | Enable the developer panel in the fixed development room or embedded sandbox |
| `page=workshop` | Open the Workshop page |
| `page=encyclopedia` | Open the card encyclopedia |
| `page=login` | Force the login page; authenticated users are redirected to the lobby |

## Project Structure

```
shared/    Shared domain models, engine, cards, actions, and protocols
server/    Authoritative backend over HTTP and WebSocket
client/    React UI, transport abstractions, and hooks
docs/      Architecture, deployment, platform design, and card progress
```

## Tech Stack

![Node](https://img.shields.io/badge/node-24.15%2B-brightgreen)
![TypeScript](https://img.shields.io/badge/TypeScript-6-blue)
![React](https://img.shields.io/badge/React-19-61dafb)
![Vite](https://img.shields.io/badge/Vite-8-646cff)
![pnpm](https://img.shields.io/badge/pnpm-10-f69220)

The backend uses Node.js, WebSocket, PostgreSQL (`pg`), and private S3-compatible storage; the frontend uses React 19, Vite 8, and TypeScript.

## Documentation

| Topic | Doc |
|---|---|
| Architecture | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Deployment | [docs/HOW_TO_DEPLOY.md](docs/HOW_TO_DEPLOY.md) |
| Platform & Workshop | [docs/PLATFORM_DESIGN.md](docs/PLATFORM_DESIGN.md) |
| Card Authoring | [docs/CARD_AUTHORING.md](docs/CARD_AUTHORING.md) |
| Card Test Template | [docs/CARD_TEST_TEMPLATE.md](docs/CARD_TEST_TEMPLATE.md) |
| Card Implementation Status | [docs/card_implementation_status.md](docs/card_implementation_status.md) |
| Custom Card Sandbox | [docs/CUSTOM_CARD_SANDBOX.md](docs/CUSTOM_CARD_SANDBOX.md) |
| Community Cards | [docs/community_cards.md](docs/community_cards.md) |
| CI Checks | [docs/operations/ci-checks.md](docs/operations/ci-checks.md) |

## Contributing

PRs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, testing, commit, and PR conventions. AI agents start from [AGENTS.md](AGENTS.md). Report security vulnerabilities privately according to [SECURITY.md](SECURITY.md).

## Support the Project

Open Agricola is free to play and nothing in it is paywalled. **Sponsorship goes entirely to running the public server** — hosting for the backend VPS and for the off-site backup machine. It is not a donation to the developer; it is what keeps the live game online.

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/titanxxh)

<a href="https://afdian.com/a/titanxxh"><img width="180" src="https://pic1.afdiancdn.com/static/img/welcome/button-sponsorme.png" alt="Afdian"></a>

## License

[Apache 2.0](LICENSE) applies to the original software. Third-party card text, artwork, and trademarks are excluded; see [NOTICE](NOTICE) for rights attribution and removal requests.
