# 67. Client decisions moved out of code comments (UI and the local sandbox)

- Status: Accepted
- Date: 2026-12-06
- Builds on: [ADR 0061](0061-source-code-carries-no-comments.md)

## Context

These decisions about the React client, the browser transport and the local Workshop sandbox lived in code comments until ADR 0061 banned comments. This record keeps them. The code is the source of truth for behaviour; this ADR is the source for the reasons.

## Decision

### App shell, startup and navigation

- **A lost connection keeps the last ready room answer.** While the maintenance overlay may cover the board, the viewer, hotseat and spectator guards stay as they were, so the board reveals nothing the ready view would not (#1816). `client/app/GameContainerApi.tsx::GameContainerApi`.
- **An unconfirmed hotseat seat never shows its board.** Hotseat snapshots carry every hand, so the handoff cover is a privacy requirement, not a courtesy. `client/app/GameContainerApi.tsx::GameContainerApi`.
- **The dev state-reload helper loads the full state, not a seat projection.** A projection has masked hands and no Game Seed, and the server would fill both in afresh. `client/app/GameContainerApi.tsx::GameContainerApi`.
- **A hotseat client walks the seats itself during setup.** Card draft and parent selection never advance `currentPlayerIndex`, so following the current player would stall. The lobby setup and `/api/game/new` share the same option-mapping helpers, and the test pins that the mapped options reach the dealt game. `server/__tests__/hotseat-setup-session.test.ts::hotseat game setup`.
- **Stale-chunk recovery ignores preload errors while the page is leaving.** Leaving cancels pending chunk loads and Safari reports them as preload errors; a reload would replace the navigation the user started. `client/app/stale-chunk-recovery.ts::installStaleChunkRecovery`.
- **Card text, card metadata and the screen chunk start at startup beside the Core Language Pack, not after it.** On a slow link total bytes decide the wait, and holding them back left the link half used (about 5 s slower on a room link). Each loader keeps its own pending request so the screen reuses the downloads. `client/app/startup-prefetch.ts::prefetchCardScreen`.
- **Server availability is read from the server's own answers.** Caddy answers 503 `server_unavailable` while the formal backend is down and the closed pre gateway answers `prerelease_maintenance`; an unreadable request counts as unavailable only while the frontend origin still answers, otherwise the device is `offline`. The client knows no window or recovery time, so maintenance and outage look alike. `client/services/server-availability.ts::ServerAvailability`.
- **A page that is leaving (`pagehide`) neither probes nor reports unavailability.** Navigation cancels its requests, and they fail like an unreachable server. `client/services/server-availability.ts::leaving`.
- **A failed session check is not a signed-out answer.** While the server is unavailable the existing user stays and the router shows the maintenance page; the check repeats when the server answers again. `client/contexts/AuthContext.tsx::refreshSessionFn`.
- **A password-reset request is never retried.** A lost response could otherwise send a second email or replay a consumed link. `client/contexts/AuthContext.tsx::requestPasswordResetFn`.
- **Browser telemetry uses one browser clock, samples 10% of sessions, uploads at most once per second and never sends game data.** `client/services/observability.ts::observeBrowser`.
- **The Web Push subscription is created before any other await.** The browser accepts `pushManager.subscribe` only while the click's user activation is alive. `client/services/web-push.ts::subscribe`.
- **The client is a pure display layer and its rehydrator imports only types.** Action callbacks are stripped by `serializeState()` on the server and are not re-attached; the server state is already normalized, so the payload holds every field the UI reads, and the module must not pull in the card catalog. `client/services/rehydrate.ts::rehydrateStateForClient`.
- **`ClientGameState` keeps `GameState`'s `ActionSpace` type, and the rehydrator casts the serialized state to it.** The callbacks are absent at runtime and the client never invokes them. Typing the state as `SerializedGameState` instead would widen every shared helper and component that accepts `GameState` (board action splitting, Moor special actions, hotseat seats, the encyclopedia window, the Replay board), so that change is deferred (#2166). `client/services/rehydrate.ts::rehydrateStateForClient`.

### Encyclopedia, dialogs, log and card art

- **Only details opened by the current document may close with `history.back()`.** History state survives a reload, but the entry before it then belongs to a discarded document, so each document carries its own token. `client/app/encyclopedia/encyclopedia-navigation.ts::DOCUMENT_TOKEN`.
- **Share URLs are built from scratch.** A shared link must not carry the sharer's room, seat or other page state. `client/app/encyclopedia/encyclopedia-url.ts::encyclopediaShareUrl`.
- **A closing modal dialog forces a style update and then restores focus to its opener.** WebKit lifts the page's inert state at the next style update, and `focus()` skips that update while a stylesheet is loading, so focus lands on the body (#2004). Reading `offsetWidth` forces the update. `client/hooks/useModalDialog.ts::useModalDialog`.
- **Rich log placeholders are split out of the locale template before player-supplied text is inserted.** A player name containing a placeholder must not become a rich element. `client/components/board/log-rendering.tsx::renderRichMessage`.
- **The resource-text token regex comes from a factory.** `parseDescription` recurses, and a shared module-level global regex would let the inner scan clobber the outer `lastIndex`. `client/components/common/ResourceText.tsx::makeTokenRegex`.
- **Workshop card art is shown with `contain`, and generated art ships at the card icon box ratio.** The icon boxes (about 181x190, `client/styles/card-sprite.css`) are slightly taller than wide. Official art is pre-cropped to them, but workshop art is arbitrary (DALL-E is 1:1, uploads vary), and `cover` would crop a 3:2 image by about 36%; a square canvas leaves only crop or letterbox. The canvas constant must stay in sync with the CSS. `client/components/common/PlayerCard.tsx::getArtStyle`; `client/app/workshop/AiCardDesigner.tsx::CARD_ART_ICON_BOX`.

### Room history and the command transport

- **After a reconnect that skips more than one history window, the reading range is kept and a gap cursor is exposed until paging reaches that range again.** No history is silently lost. `client/hooks/useRoomHistory.ts::useRoomHistory`.
- **The fetched gap page is the first common-prefix anchor with the loaded range.** A reconnect may leave no overlapping live record to compare. `client/hooks/useRoomHistory.ts::loadOlder`.
- **A different login may replace an idle tab command scope, but pending identities fail closed.** They are never turned into new operations. `client/services/gameTransport.ts::WsGameTransport.connect`.
- **When journaled commands exist, the scope is reported as already expired.** The server then rejects those identities; they are never silently replaced by a new scope. `client/services/gameTransport.ts::readScope`.
- **Recovery resolves journaled identities through receipts before checking the old Room.** A completed newGame may already have retired the Room, and a creation may not have returned a room id. `client/services/gameTransport.ts::WsGameTransport.restore`.
- **The ready waiter is registered before `join` is sent.** `roomJoined` and the full snapshot can arrive in the same event-loop turn, and a playing Room is never ready on the acknowledgement alone. `client/services/gameTransport.ts::WsGameTransport.restore`.
- **Event waiters belong to recovery's serial protocol only.** Ordinary request errors never reject them, except `client_refresh_required`, so other commands' independently correlated promises stay intact. `client/services/gameTransport.ts::WsGameTransport.handleMessage`.
- **Room-creation resume is attached before connect.** Receipt recovery then settles the original creation instead of leaving it unresolved. `client/services/gameTransport.ts::resumeRoomCreation`.

### Local Workshop sandbox

- **The browser-local core runs only the single-player Workshop playtest and never writes shared `GameState`.** Real rooms stay server-authoritative through `GameSession`; this is the accepted divergence of wayfinder map #605, so multiplayer rule decisions must not be routed through the local core. See [ADR 0052](0052-workshop-code-runs-only-in-the-browser.md). `client/local-sandbox/worker-core.ts::LocalSandboxCore`.
- **Worker globals that reach storage, network or nested workers are replaced by own non-writable `undefined` properties.** `indexedDB`, `caches` and `navigator` are read-only inherited getters, so plain assignment throws and leaves them; the shadow also covers recovery of `globalThis` through a Function-constructor escape. The function returns the keys it could not remove so callers log instead of assuming success. This is defense-in-depth; the boundary is the opaque iframe (ADR 0052). `client/local-sandbox/worker-capabilities.ts::stripWorkerCapabilities`.
- **Nested-worker constructors and their helpers are denied too.** A fresh worker global would resurrect the removed capabilities. `client/local-sandbox/worker-capabilities.ts::DANGEROUS_WORKER_GLOBALS`.
- **`crypto.randomUUID` is polyfilled from `getRandomValues` in the worker.** Opaque-origin Chromium workers lack the secure-context-only method, and the fix must not relax the opaque origin. `client/local-sandbox/worker-crypto.ts::ensureRandomUUID`.
- **Each native card source is evaluated once and cached.** A card module may register module-level hooks, which must not register twice. `client/local-sandbox/native-card-source.ts::loaded`.
- **Browser-card-test Workers are prebuilt as self-contained bundles.** Blob Workers in opaque frames cannot fetch an ESM graph, even in Vite dev. A prerelease build may reuse Worker assets emitted by an earlier process. `scripts/vite-browser-card-tests.ts::worker plugin`.
- **The installed service Worker never loads app chunks.** The app and the Worker may share source files, but the precache excludes app chunks. `scripts/vite-service-worker.ts::chunk precache`.
- **IndexedDB writes resolve on transaction commit, not request success.** A request can succeed and the transaction still abort, losing the data. `client/local-sandbox/persistence.ts::IndexedDbGameStore`.
- **Saves are chained.** Each save opens its own IndexedDB connection, so a slow older write could commit after a newer one and overwrite the slot, for example a `pagehide` flush racing an in-flight debounced write. `client/local-sandbox/persistence.ts::createDebouncedSaver`.
- **The saved-game slot is namespaced by an immutable owner key (user id, or `anon`).** A later account on a shared browser must not resume and read an earlier user's unpublished card source. `client/local-sandbox/persistence.ts::openLocalGameStore`.
- **The `sessionStorage` launch config records its owner and is verified on read.** Same-origin `sessionStorage` survives logout within a tab and the config holds unpublished `effect_code`, so a stash from another account is rejected and cleared. `client/local-sandbox/workshop-launch.ts::readLocalSandboxConfig`.

## Consequences

- Deleting the comments loses no recorded reason; each bullet names the symbol that carries the behaviour.
- Changing one of these behaviours means updating this ADR in the same change.
- Pointers name symbols, not line numbers, so they survive edits.
