# 68. Verification, release and test decisions moved out of code comments

- Status: Accepted
- Date: 2026-12-06
- Builds on: [ADR 0061](0061-source-code-carries-no-comments.md)

## Context

These decisions about CI, release verification, backup tooling and test fixtures lived in code comments until ADR 0061 banned comments. This record keeps the ones that are not stated in another ADR, `docs/architecture/testing.md`, `docs/HOW_TO_DEPLOY.md` or `docs/CARD_TEST_TEMPLATE.md`. The code is the source of truth for behaviour; this ADR is the source for the reasons.

## Decision

### Test scope and fixtures

- **Tests of code the candidate itself runs in production stay in release verification.** The candidate's `docker-compose.prod.yml` is what ordinary Compose maintenance reads, `feedback-owner-cli.ts` runs from the candidate's app container, and the candidate runs `storage-archive-cli`. Tooling the trusted producer runs at release time is tested in the `tooling` project instead. `scripts/__tests__/docker-compose-prod-binding.test.ts`, `scripts/__tests__/verify-feedback-deployment-postgres.test.ts`, `scripts/test-project-globs.ts::SLOW_SCRIPTS_INCLUDE`.
- **Pure-domain test files run with `isolate: false`.** Four paired GitHub runs (#1939) showed no module state leaking across those files. `vitest.config.ts::projects` (`fast-shared`).
- **The `fast` task takes `VITEST_MAX_WORKERS` from the runner environment, and `slow` does not.** Four workers suit a 4 vCPU GitHub runner for `fast` (#1939), but `D099_EarthenwarePotter-session` times out with four workers in `slow`. The value never enters the task command, so the configuration hash does not depend on it. `scripts/ci/verification-tasks.ts::fastWorkerEnvironment`.
- **Test ports are picked in 20000-32767, below the Linux (32768+) and macOS (49152+) ephemeral ranges.** An isolated app binds its ports only after dependencies and builds are ready, so a parallel test's `listen(0)` could otherwise take a port reserved earlier. `scripts/test-ports.ts::FIRST_PORT`.
- **A maintenance connection for CREATE and DROP DATABASE disables statement timeouts, including role and database defaults.** Both can wait for a cluster checkpoint, and a cancelled DROP leaves an invalid database that nobody can connect to and that stops autovacuum cluster-wide. `scripts/invalid-databases.mjs::dropInvalidDatabases` finishes those drops before tests start. `server/__tests__/_helpers/postgres.ts::databaseMaintenance`.
- **The disposable harness PostgreSQL cluster runs without fsync.** The immediate checkpoint each CREATE or DROP DATABASE waits for otherwise stalls every database-level test for minutes under a CPU-bound run. `scripts/ci/owner-local-run.ts::HARNESS_POSTGRES_ARGS`.
- **Local services never derive a test connection from an external app URL.** Worktrees share dependencies and data with the main checkout, so tests get a separate database. `scripts/local-services.mjs`.
- **`GamePreferencesStore` is imported after the opening-seat mock in the router test helper.** The store loads `room.ts`, which must bind the mocked `randomInt`; reordering the imports silently breaks seat determinism. `server/__tests__/_helpers/room-router.ts`.
- **Retained-game fixtures reproduce deployed shapes.** They capture genuine old-format pending trees, including dormant placement reactions, and restore them with the current official registry instead of rewriting card IDs. The restore helper drops `ownActionEvents`, because the deployed generations predate direct-host receipts in nodes and activation frames. See [ADR 0031](0031-explicit-action-space-use-subscriptions.md). `server/__tests__/E77_Mattock-session.test.ts::installRetainedMattock`, `::restore`.
- **The Action Log must keep rendering rows that retained classic games already recorded.** Those rows carry the raw ad-hoc action id (`card_CFL039_Cosmographer_place`), and the log localizes them by card without showing the id. `client/components/board/__tests__/ActionLog.test.tsx` (`names unnamed card actions by their card`).
- **A scoped migration still waits for an instance that holds the exclusive advisory lock.** During a rolling upgrade an older app instance takes the exclusive lock, and a newer scoped migration must not run beside it. `server/__tests__/migration-lock.test.ts` (`keeps the database-wide lock for the default schema`).
- **The listener purity guard has stated limits.** It protects only executed listener branches, its proxies live for one invocation so the returned flow may still mutate state when its leaves execute, and guarded inputs lose reference identity with objects captured outside the listener; tests that need identity use `resolveAuthoritative`. See [hooks](../architecture/hooks.md). `shared/cards/__tests__/listener-purity-guard.ts::listenerPurityInterceptor`.

- **Linux WebKit verifies cross-site OAuth registration under ITP, but not the Partitioned (CHIPS) session; the iPhone session stays a manual device check.** The WPE port's libsoup cannot store Partitioned cookies, and GitHub Actions run only on `ubuntu-latest`, so no Safari runner exists. The test records a `limitation` annotation and still asserts account creation (#2168). `e2e-tests/oauth-onboarding.spec.ts`, `server/auth-cookies.ts`.
- **Jump recursion is tested with real cards, not stub listeners.** Each jumping card checks its own ID in `actionContext.jumpChain`, which every nested jump extends. A→A guards and nested chain growth are covered; an A→B→A stub cycle would need runtime listener (un)registration, a test-only production seam (#2168). `server/__tests__/place-farmer-jump-recursion.test.ts`, `shared/actions/effects/__tests__/place-farmer-jump.test.ts`.

- **Tests that drive real PostgreSQL, S3, containers, builds or child processes keep their enlarged timeouts.** Their cost is the real resource under full-suite load, not a wait the test could replace with a condition (#2169): `storage-archive`, `database-maintenance`, `empty-storage-bootstrap`, `validate-backup`, `restart-local-processes`, `candidate-verification-pages` and `isolated-browser` under `scripts/__tests__/`, `server/connection/__tests__/ws-server.test.ts`, `e2e-tests/public-asset-worker.spec.ts` and the natural-game probe in `server/__tests__/D099_EarthenwarePotter-session.test.ts`. Fixed sleeps and silence-period polling are not covered by this; tests wait for a state.

### Verification configuration and producers

- **Inputs of the configuration hash are never removed or added for earlier commits.** Recomputing an earlier commit's hash must reproduce the value its verification bound. Inputs removed with the release tools (#1978) stay listed, and later-added inputs are keyed to a file only newer catalogs contain: `scripts/verify-parallel.mjs` counts only in trees that have the browser spec weight table. `scripts/ci/verification-tasks.ts::configurationPath`, `::verificationConfiguration`.
- **An owner-local plan for a carried receipt follows the catalog of the producer that made it.** With `producerSha`, chromium selections use that producer's weight table, or the earlier index-modulo assignment, so the receipt keeps its own plan. `scripts/ci/owner-local-execution.ts::canonicalOwnerLocalCommands`.
- **A requested modern (`uid-rootless-v1`) run is never hidden by an older historical success.** `legacy-stable` evidence is used only when no modern attempt exists. `scripts/ci/candidate-acceptance.ts::checkCandidateVerification`.
- **The owner policy commit is trusted beyond current main.** `ownerPolicy` is the commit host owner-tools also run. Its own trusted-policy image stays importable after main changes the verification configuration or image tooling, provided the commit is reachable from protected main; every other image purpose is rechecked against current main. `scripts/ci/container-images.ts::trustedProducer`, `::verifyContainerImageBuild`.
- **`TRUSTED_PRODUCER_PATHS` lists only the public files an image and its consumers share with protected main.** They are the image workflow and receipt code, intake limits, production Compose and the host backup scripts. The owner's release and host tools moved to the owner repository (#1978), whose producer checkout and contract tests bind them (#1964). `scripts/ci/container-images.ts::TRUSTED_PRODUCER_PATHS`.
- **Owner-policy prerelease evidence is used only when complete, or when every unfinished task already has a run in progress.** A waiting caller then does not request a second run. Partial owner evidence falls back to the current configuration, whose missing tasks are requested in full against current main. `producerSha` names the owner's trusted policy commit for a source update, so a later main change to the configuration cannot void evidence the running policy accepts; see [ADR 0046](0046-prerelease-rebind-after-formal-release.md). `scripts/ci/prerelease-acceptance.ts::AcceptanceOptions`.
- **Archive structure is validated before native Docker loads an image with candidate-selected tags.** `scripts/ci/container-image-build.ts::verifyBuiltImage`.

### Formal identity boundary

- **The boundary binds the router wiring files themselves and traverses only the identity modules.** Unrelated game handlers and page implementations can then ship independently. A listed file counts only where the tree has it: `deploy-backend.sh` left with the owner tools (#1978), which changes the boundary of later commits once while earlier commits still recompute the boundary they were accepted with. `scripts/ci/formal-identity-boundary.ts::wiring`.
- **Every quoted relative path counts as a dependency of an identity module,** including re-exports, side effects and literal dynamic imports. A computed module name or alias cannot prove an unchanged closure, so such a tree is classified as unclassified. `scripts/ci/formal-identity-boundary.ts::formalIdentityBoundary`.
- **Imports stop at game code.** `server/auth.ts` reaches `server/db.ts`, whose migrations and replay retention import room persistence and replay codecs. Those modules hold no identity, so a game-only change must not close pre; the database layer itself (`db.ts`, `postgres.ts`, `migrations.ts`) is still hashed. `scripts/ci/formal-identity-boundary.ts::gameCode`.
- **`IDENTITY_BOUNDARY_PATHS` leaves out `server/index.ts`, `ws-server` and `PageRouter` on purpose.** The fast rebind path runs handoff and boundary checks on every engine against the live formal build, which exercises those routes (see [ADR 0046](0046-prerelease-rebind-after-formal-release.md)). `scripts/ci/identity-boundary-paths.ts::IDENTITY_BOUNDARY_PATHS`.
- **Prerelease browser-visible metadata is public only,** with no cookies, service keys, redirects or request-derived origins. `scripts/prerelease/browser-policy.ts::readBrowserAuthPolicy`.

### Backup and restore

- **Backup scratch compares database names, not hosts.** Distinct names also reject aliases of the source host without trusting DNS spelling, and scratch must never use the source database. `scripts/backup-scratch.ts::targetUrl`.
- **Normal scratch cleanup drops the database without `FORCE`; only expired, abandoned workers use `WITH (FORCE)`.** A pool can resolve `end()` before its sockets finish closing, and PostgreSQL drains them. `scripts/backup-scratch.ts::cleanOwned`.
- **`pg_dump` and `pg_restore` read connection options from a private libpq service file.** Credentials then stay out of argv, `docker inspect` and the archive. Newlines cannot be represented, so such values are rejected. `scripts/storage-archive.ts::pgTool`.
- **Deletion facts are unioned and never replaced.** `ledger-export` merges the existing independent copy before refreshing it, so a restored or stale source cannot replace newer facts. Restore requires an authoritative, separately retained ledger even when empty; ordinary archives intentionally cannot supply it. See [ADR 0045](0045-owner-local-backup-and-cutover-validation.md). `scripts/storage-archive.ts::mergeLedger`, `scripts/storage-archive-cli.ts` (`ledger-export`, `CURRENT_ERASURE_LEDGER`).
- **A restore target stays detached from ingress until validation succeeds.** The durable `restore:` barrier row in `data_imports` also prevents accidental startup after a failed restore. `scripts/storage-restore.ts::restoreStorageArchive`.

## Consequences

- Deleting these comments loses no recorded reason; each bullet names the symbol or test that carries the behaviour.
- Changing one of these behaviours means updating this ADR in the same change.
- Pointers name symbols, not line numbers, so they survive edits.
