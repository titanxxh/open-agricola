# Contributing to Open Agricola

[English](CONTRIBUTING.md) | [中文](CONTRIBUTING_zh.md)

Thank you for your interest in Open Agricola. Please read this guide before opening an issue or pull request.

## Development Environment

Prerequisites:

- **Node.js 24.15 or newer, excluding the Node 25 line.** `engines` declares `^24.15.0 || >=26.0.0`: `jsdom` 30 accepts only `^24.15.0 || >=26.0.0`, skipping Node 25 entirely. Native dependencies such as `canvas` are compiled against the Node ABI, so an older runtime causes a `NODE_MODULE_VERSION` mismatch.
- **pnpm.** The required version is pinned in the `packageManager` field of `package.json`; run `corepack enable` to select it automatically.
- **System libraries and build tools required by canvas.** Without them, `pnpm install` fails while compiling canvas:

  ```bash
  # Debian / Ubuntu
  sudo apt-get install -y build-essential pkg-config python3 \
    libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev libpixman-1-dev

  # macOS
  brew install pkg-config cairo pango libpng jpeg giflib librsvg pixman
  ```

Install dependencies and start the project:

```bash
pnpm install
./restart-local.sh    # Unified app start/restart entry point; backend (5175) and frontend (5173) on 127.0.0.1
./restart-local.sh --intranet   # Bind to the LAN IP instead, for testing from another machine
```

## Testing

The project has three test layers:

- **Unit** (`shared/**/__tests__/*.test.ts`) — pure domain logic.
- **Session** (`server/__tests__/*.test.ts`) — instantiate `GameSession` directly and assert `state`, `pending`, `log`, and `scores`. Rule correctness belongs at this layer.
- **E2E** (`e2e-tests/*.spec.ts`) — Playwright browser tests that require the frontend and backend to be running.

```bash
pnpm test:fast              # Complete local fast projects
pnpm test                   # Full Vitest suite: fast + slow
pnpm verify focus <file.test.ts> # Focused Vitest checks during debugging; no app restart
pnpm verify prepush         # Optional complete local fast gate, types, boundaries, and lint
pnpm verify <file.spec.ts>   # Restart an isolated app and run Playwright
pnpm verify status          # Check whether verification records match current sources
pnpm run test:e2e           # Playwright E2E
pnpm run lint               # ESLint; errors must be zero
```

During debugging, run focused tests for the affected behavior. Test, tooling, and documentation edits do not require an app restart on every iteration. For local app, UI, or WebSocket reproduction, restart with `./restart-local.sh`; `pnpm verify <file.spec.ts>` handles this in an isolated environment. Record the actual local scope. `pnpm verify prepush` remains an optional complete fast gate.

PR and main CI use the same scope rules and always evaluate the required `verify` check. Routine verification selects from dependency evidence as best effort. Incomplete evidence widens within a bounded layer, and only a full trigger selects the complete catalog. Selected browser checks run on GitHub. GitHub Actions results are authoritative for integration and release; local runs are not a prerequisite. A release requires successful full candidate evidence for the same commit and verification configuration. See [deployment operations](docs/HOW_TO_DEPLOY.md).

Session fixtures distinguish real startup from prepared work scenarios; see [the card testing template](docs/CARD_TEST_TEMPLATE.md#52-preparing-state). Verification records, test-service setup, and full local CI are described in [CI operations](docs/operations/ci-checks.md). Records help identify stale results and never skip checks automatically.

`./restart-local.sh` is the only shell script contributors need. Release and deployment tools are maintainer-only and live in the owner's private repository; they are not part of any contribution workflow. Host backup and offsite scripts are not in this repository.

## Architecture Boundaries

- The project has three layers: `shared/` for domain logic, `server/` for HTTP and WebSocket services, and `client/` for the React UI. The frontend renders and collects input; it **does not adjudicate rules**.
- Backend `GameSession` in `server/game/authoritative-session.ts` is the sole writer of `GameState`.
- Keep card behavior inside the card file whenever possible. Do not add per-card `if-else` branches to core files, create a centralized card-effect registry, or hard-code card rules in the frontend.

Card rules live in the Card contract at the top of [docs/CARD_AUTHORING.md](docs/CARD_AUTHORING.md), and `pnpm run check:architecture` enforces the mechanical ones. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for architecture details. Before changing a card, read [docs/CARD_TEST_TEMPLATE.md](docs/CARD_TEST_TEMPLATE.md) and provide the required test description.

## Commits and Pull Requests

- Use concise English commit subjects with one of these prefixes: `feat:`, `fix:`, `refactor:`, or `docs:`.
- Always rebase onto `main`; do not create merge commits.
- Before every push, rebase onto `main` and resolve conflicts. Run local checks as needed, then wait for all selected GitHub Actions checks on the resulting head. Fix failures; skipped required work does not establish a pass. You do not need to duplicate the complete CI checks locally.
- Official card changes must update [docs/card_implementation_status.md](docs/card_implementation_status.md). Changes to shared extension points such as hook phases, ActionFlow nodes, or protocols must update the matching module document under [docs/architecture/](docs/architecture/).

## Issues

Use the issue templates for bug reports and feature requests. For rule bugs found during a game, prefer the in-game Bug Report button because it automatically attaches the replay needed for diagnosis.
