# 65. Platform decisions moved out of code comments (rooms, connections, accounts, storage, database)

- Status: Accepted
- Date: 2026-12-06
- Builds on: [ADR 0061](0061-source-code-carries-no-comments.md)

## Context

These platform decisions lived in code comments until ADR 0061 banned comments. This record keeps them. The code is the source of truth for behaviour; this ADR is the source for the reasons.

## Decision

### Database and migrations

- **A migration may not create database-wide objects outside the bootstrap extension list.** Roles, schemas, publications and `public.`-qualified names would race between concurrently migrating schemas under the schema-scoped lock. `server/__tests__/migration-lock.test.ts` `::keeps every database-wide object of the migrations in the bootstrap list`.
- **Schema-scoped migration locks are opt-in by environment.** They apply only to a non-default schema, when the lock table is large enough and the database-wide extensions already exist. The default schema of the formal and prerelease applications always takes the database-wide lock. `server/database/migrations.ts` `::migrationLockScope`.
- **The lock table size is part of the contract.** One migration transaction holds about 1,200 lock entries, and PostgreSQL's default `max_locks_per_transaction` of 64 fits about five. `docker-compose.local.yml` sets 1024 so test and E2E schemas migrate concurrently; a smaller table keeps every migration serialized. `server/database/migrations.ts` `::CONCURRENT_MIGRATION_LOCKS`.
- **A scoped migration takes the database-wide lock shared, plus a per-schema key.** A default-schema migration, and any instance from before schema scoping, takes the database-wide lock exclusively, so the shared hold still excludes them while the two-key lock serializes only this schema. `server/database/migrations.ts` `::lockMigration`.
- **The pool passes `-c statement_timeout=0` explicitly.** `pg` leaves a zero `statement_timeout` out of the startup packet, so a role or database default would stay in force while the code means "no limit". `server/database/postgres.ts` `::PostgresDatabase.constructor`.
- **Sibling async transactions inside one parent queue behind each other.** Savepoints are connection-wide, so concurrent siblings could release or roll back one another's scope; each child scope has its own queue so genuinely nested work stays reentrant. `server/database/postgres.ts` `::PostgresDatabase.transaction`.

### Account lock order and sessions

- **Every path that touches a user locks the user row first, then tokens, sessions or bindings.** Password reset, account deletion, prerelease source lookup, fix-graph edits (all recipients before any report) and Web Push enqueue (`FOR KEY SHARE` on the user) share this order, so they cannot deadlock and deletion cascades never interleave with them. `server/auth.ts` `::resetPasswordWithToken`, `server/prerelease-authority.ts` `::source`, `server/bug-report/feedback-service.ts` `::lockFixGraph`, `server/web-push/store.ts` `::enqueueWebPush`.
- **A password login cannot outlive a concurrent reset.** `createSession` rechecks the verified password hash under the user lock, and `changePassword` is a compare-and-set on that hash, so a reset that committed in between wins. `server/auth.ts` `::createSession`, `::changePassword`.
- **Password reset answers `{ ok: true }` for unknown, OAuth-only and cooling-down accounts.** A different answer would let callers enumerate accounts. `server/auth.ts` `::requestPasswordReset`.
- **The account-link OAuth callback neither consumes nor exchanges the code.** Navigation has left the frontend's cookie partition, so the code travels to the frontend in the URL fragment, with `Referrer-Policy: no-referrer`. `server/oauth/handler.ts` `::handleOAuthCallback`.
- **The redirect to the app ends in an explicit empty fragment (`#`).** Without it browsers inherit an old credential fragment onto the new URL. `server/frontend-hosting.ts` (308 redirect to the app destination).
- **Client IP trusts only the last `X-Forwarded-For` entry, and only when the proxy is trusted.** That entry is the one the nearest proxy appended; earlier entries are attacker-controlled. `server/client-ip.ts` `::clientIp`.

### Rooms, access and the HTTP sandbox

- **A stored non-NULL room access policy that fails to decode throws.** Falling back to a default could turn a private room public. `server/game/room-access.ts` `::decodeRoomAccess`.
- **Beta Access search also lists email-unverified accounts; invitation search requires a verified email.** Accounts pending deletion are never offered in either scope. `server/game/room-access.ts` `::searchPlayersByPrefix`.
- **The HTTP game sandbox is a development surface ([#993](https://github.com/titanxxh/open-agricola/issues/993)).** Unless anonymous access is allowed, every call needs a session, so unauthenticated callers cannot drive server-side `GameSession`s. `server/game-router.ts` `::handleGameRoute`. The `X-Viewer-Player` seat guard is described in `docs/architecture/contract.md`.
- **Games carry no Workshop cards ([ADR 0052](0052-workshop-code-runs-only-in-the-browser.md)), and rows persisted earlier with empty card fields still load.** Room restore must tolerate the missing field. `server/connection/ws-server.ts` `::restoreRooms`.
- **The public ingress is one origin, and routing cookies convey node affinity only, never authentication.** `server/ingress.ts` `::createPublicIngress`.
- **Invalidation fan-out is durable.** Notifications may speed it up but cannot replace acknowledgements. `server/invalidation.ts` `::InvalidationStore`.
- **Invalidation takes locks in the order authoritative writes do: shared barrier, owner rows, platform rows.** That order guarantees no Room reappears across an invalidation. `server/invalidation.ts` `::begin`.
- **Partial or malformed prerelease configuration fails closed, and candidate code receives only the target key.** `server/prerelease-authority.ts` `::configuredPrereleaseTarget`.
- **The prerelease identity advisory lock is also taken by source-revocation triggers.** Erase and future cleanup therefore cannot interleave. `server/prerelease-identity-lifecycle.ts` `::lockPrereleaseIdentity`.

### Observability

- **The operations handoff redirect sends `Referrer-Policy: strict-origin`.** The one-time ticket lives only in the request URL and must never reach a Referer; `strict-origin` still keeps the opener's origin on the redirected navigation, which is how the dashboard gateway admits a launch from the site's operations page. `no-referrer` dropped the origin and the gateway refused the request. `server/observability/http.ts` `::createOperationsHandler`, `server/__tests__/observability-http.test.ts` `::keeps the app origin as Referer through the handoff redirect`.
- **The Grafana proxy builds an explicit header allowlist.** Neither credentials nor client-supplied auth or proxy headers reach Grafana. `server/observability/http.ts` `::createOperationsHandler`.

### Bug-report feedback

- **Deployment evidence enters only through the owner SSH CLI.** No HTTP route accepts it, and the CLI refuses to run in CI. `server/bug-report/feedback-owner-cli.ts` `::feedbackOwnerCommand`.
- **If the atomic inbox transaction fails, the feedback operation and its proof stay committed.** The operation is marked `notification_transaction_failed` so it can be retried. `server/bug-report/feedback-service.ts` (the catch around the inbox transaction).
- **Fix verification reads public repository data only.** It never uses the Issue Submission App credentials or the owner CLI. `server/bug-report/github-fix-verifier.ts` `::GitHubFixVerifier`.
- **Historical source intents are stored durably but cannot send until the final audited fix is fenced.** `server/bug-report/historical-feedback.ts` (the backfill loop that records triage intents).

### Storage

- **Resource deletion takes the shared capture lock before any resource row lock, in each of the collector's two transactions.** That keeps deletion from interleaving with a backup capture ([ADR 0040](0040-online-daily-backup-preserves-game-availability.md)). `server/storage/backup-coordination.ts` `::tryResourceDeletion`.
- **The staging record is committed before any object is created.** Failed uploads and abandoned preparations then stay visible to another collector for cleanup. `server/storage/resource-store.ts` `::stage`.
- **A read rechecks readiness and the removal ledger after the network fetch.** A concurrent takedown wins over the fetched data. `server/storage/resource-store.ts` `::read`.
- **The caller persists its independent erasure ledger before establishing the database block barrier.** The removal then survives a database restore. `server/storage/resource-store.ts` `::blockHash`.

### Web Push

- **The encrypted payload is exactly `{kind, deliveryId, title}`.** No report title, message, room or player data may ride along, and already-deployed service Workers read every field. `server/__tests__/web-push-provider.test.ts` (the push payload test).
- **Endpoints are accepted only from an allowlist of push-service hosts and paths.** That includes Chrome's FCM endpoints on `fcm.googleapis.com` and newer Google push hosts such as `jmt17.google.com`, which keep the `/fcm/send/` path. `server/web-push/provider.ts` `::pushEndpoint`.
- **`deviceId` is a random browser-local unbind capability and is never returned or logged.** `server/web-push/store.ts` `::unbind`.
- **The device capability is reserved under an authenticated login before the browser permission prompt opens,** with a per-login limit (`DEVICES_PER_LOGIN`). `server/web-push/store.ts` `::updatePreference`.
- **A live endpoint belongs to one device binding.** A preference write by another device cannot move it. `server/web-push/store.ts` `::updatePreference`.

## Consequences

- Deleting the source comments loses no recorded reason for these platform behaviours.
- Changing one of these behaviours means updating this ADR in the same change.
- Pointers name symbols, not line numbers, so they survive edits.
