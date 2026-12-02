import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { clearStoredUndoHistory } from '../game/persistence/retained-undo-history'
import { reclaimUnreachableRecovery } from '../game/persistence/unreachable-recovery'
import type { PostgresDatabase } from './postgres'

export const DATABASE_EXTENSIONS = ['citext']
export const CONCURRENT_MIGRATION_LOCKS = 1024

export type MigrationLockInput = { schema: string | null; maxLocksPerTransaction: number; installedExtensions: number }

export function migrationLockScope({ schema, maxLocksPerTransaction, installedExtensions }: MigrationLockInput): 'database' | 'schema' {
  return schema !== null && schema !== 'public' && maxLocksPerTransaction >= CONCURRENT_MIGRATION_LOCKS
    && installedExtensions === DATABASE_EXTENSIONS.length ? 'schema' : 'database'
}

async function lockMigration(db: PostgresDatabase): Promise<void> {
  const row = await db.prepare(`
    SELECT current_schema() AS schema, current_setting('max_locks_per_transaction')::integer AS locks,
      (SELECT count(*)::integer FROM pg_extension WHERE extname = ANY(?::text[])) AS extensions
  `).get<{ schema: string | null; locks: number; extensions: number }>(DATABASE_EXTENSIONS)
  if (!row || migrationLockScope({ schema: row.schema, maxLocksPerTransaction: row.locks, installedExtensions: row.extensions }) === 'database') {
    await db.query('SELECT pg_advisory_xact_lock(962)')
    return
  }
  await db.query('SELECT pg_advisory_xact_lock_shared(962)')
  await db.prepare('SELECT pg_advisory_xact_lock(962, hashtext(?))').get(row.schema)
}

async function movePrereleaseMigrationVersions(db: PostgresDatabase): Promise<void> {
  const row = await db.prepare(`
    SELECT to_regclass(format('%I.prerelease_external_identities', current_schema())) IS NOT NULL AS prerelease,
      to_regclass(format('%I.web_push_bindings', current_schema())) IS NOT NULL AS web_push,
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'rooms' AND column_name = 'card_edition') AS card_edition,
      EXISTS (SELECT 1 FROM postgres_schema_migrations WHERE version = 9047) AS moved,
      EXISTS (SELECT 1 FROM postgres_schema_migrations WHERE version = 47) AS legacy
  `).get<{ prerelease: boolean; web_push: boolean; card_edition: boolean; moved: boolean; legacy: boolean }>()
  if (!row?.prerelease || row.moved || !row.legacy) return
  if (row.web_push || row.card_edition) throw new Error('Prerelease migration versions 47-50 are ambiguous; restore the database from its backup')
  await db.exec('UPDATE postgres_schema_migrations SET version = version + 9000 WHERE version IN (47, 48, 50)')
}

export async function migratePostgres(db: PostgresDatabase): Promise<void> {
  await db.transaction(async () => {
    await lockMigration(db)
    await db.exec('CREATE TABLE IF NOT EXISTS postgres_schema_migrations (version integer PRIMARY KEY)')
    const migrations: Array<string | ((db: PostgresDatabase) => Promise<unknown>)> = ['schema.sql', '002-platform-concurrency.sql', '003-report-claims.sql', '004-shared-objects.sql', '005-resource-reference-validation.sql', '006-command-receipts.sql', '007-command-input-windows.sql', '008-data-imports.sql', '009-room-ownership.sql', '010-room-presence.sql', '011-shared-invalidation.sql', '012-development-room-slots.sql', '013-observability.sql', '014-room-seat-owners.sql', '015-workshop-submissions.sql', '016-retire-workshop-oauth.sql', '017-retire-workshop-owner-approval.sql', '018-workshop-submission-deletion.sql', '019-workshop-art-urls.sql', '020-workshop-references.sql', '021-account-link-pkce.sql', '022-fractional-result-scores.sql', '023-online-room-admission.sql', '024-onboarding-browser-binding.sql', '025-room-invitations.sql', '026-room-color-confirmation.sql']
    migrations.push('027-game-creation-configuration.sql')
    migrations.push('028-moor-balance-rules.sql')
    migrations.push('029-game-termination.sql')
    migrations.push('030-bug-report-client-diagnostics.sql')
    migrations.push('031-game-opening-facts.sql')
    migrations.push('032-room-retention-policy.sql')
    migrations.push('033-password-reset.sql')
    migrations.push('034-team-result-archive.sql')
    migrations.push('035-team-room-members.sql')
    migrations.push('036-beta-access.sql')
    migrations.push('037-prerelease-authority.sql')
    migrations.push('038-workshop-public-versions.sql')
    migrations.push('039-prerelease-identity-generations.sql')
    migrations.push('040-bug-report-feedback.sql')
    migrations.push('041-bug-report-triage.sql')
    migrations.push('042-bug-report-fix-links.sql')
    migrations.push('043-bug-report-release-feedback.sql')
    migrations.push('044-historical-feedback-subjects.sql')
    migrations.push('045-feedback-summary-and-deletion.sql')
    migrations.push('046-browser-auth-policy.sql')
    migrations.push('047-web-push.sql')
    migrations.push('048-classic-card-edition.sql')
    migrations.push('049-retire-workshop-public-cards.sql')
    migrations.push('050-native-workshop-drafts.sql')
    migrations.push('051-replay-retention.sql')
    migrations.push('052-user-game-preferences.sql')
    migrations.push('053-turn-reminders.sql')
    migrations.push('054-replay-packages.sql')
    migrations.push(clearStoredUndoHistory)
    migrations.push(reclaimUnreachableRecovery)
    migrations.push('057-irrigation.sql')
    await movePrereleaseMigrationVersions(db)
    migrations.push('9047-prerelease-sessions.sql')
    migrations.push('9048-team-room-members.sql')
    migrations.push('9050-prerelease-handoff-receipts.sql')
    for (const [index, migration] of migrations.entries()) {
      const version = typeof migration === 'string' && migration !== 'schema.sql'
        ? Number.parseInt(migration.slice(0, migration.indexOf('-')), 10)
        : index + 1
      if (await db.prepare('SELECT version FROM postgres_schema_migrations WHERE version = ?').get(version)) continue
      if (typeof migration === 'string') await db.exec(readFileSync(join(import.meta.dirname, migration), 'utf8'))
      else await migration(db)
      await db.prepare('INSERT INTO postgres_schema_migrations (version) VALUES (?)').run(version)
    }
  })()
}
