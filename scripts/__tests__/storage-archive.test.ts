import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { vi, afterEach, beforeEach, expect, it } from 'vitest'

// Multiple native dump/restore containers also run on ARM hosts under full-suite load.
// Keep all byte-integrity assertions; allow the complete restore sequence to finish.
vi.setConfig({ testTimeout: 120000, hookTimeout: 180000 })
import { storageFixture } from './_helpers/storage-fixture'
import { directoryDumpDigest, exportStorageArchive } from '../storage-archive'
import { restoreStorageArchive, validateArchiveInIsolation } from '../storage-restore'
import { validateStorage } from '../storage-validation'
import { ResourceStore } from '../../server/storage/resource-store'
import { databaseMaintenance, getTestDatabaseUrl } from '../../server/__tests__/_helpers/postgres'
import { releaseAll, releaseQueue } from '../../server/__tests__/_helpers/release-all'
import { testStorageEnvironment } from '../../server/__tests__/_helpers/objects'
import { PostgresDatabase } from '../../server/database/postgres'
import { S3ObjectStore } from '../../server/storage/s3-store'
import { PostgresRoomPersistence } from '../../server/game/persistence/postgres-adapter'
import { snapshotToRoom } from '../../server/game/room'
import { RoomDirectory } from '../../server/game/room-directory'
import { queueMissingReplayPackages } from '../../server/game/replay-package/job-store'
import { assertStorageReady } from '../../server/db'
// A timed-out test body keeps running and may register more cleanups during or
// after teardown, so every cleanup is self-contained and runs even after a failure.
let cleanups = releaseQueue()
beforeEach(() => { cleanups = releaseQueue() })
afterEach(async () => {
  try { await cleanups.release() } finally { vi.unstubAllEnvs() }
})
const dropDatabase = async (name: string) => {
  const admin = databaseMaintenance()
  try { await admin.exec(`DROP DATABASE IF EXISTS "${name}"`) } finally { await admin.close() }
}
it('round-trips native PostgreSQL recovery bytes and private S3 objects, then applies newer erasure facts', async () => {
  const fixture = await storageFixture(); cleanups.register(() => fixture.close())
  const archive = join(fixture.root, 'archive')
  const manifest = await exportStorageArchive({ connectionString: getTestDatabaseUrl(), db: fixture.db, objects: fixture.resources.objects, root: archive, sourceBuildId: 'test-build', mode: 'maintenance', signal: new AbortController().signal })
  expect((await readdir(archive)).filter(name => name.startsWith('.pg-client-'))).toEqual([])
  const admin = databaseMaintenance()
  cleanups.register(() => admin.close())
  const makeTarget = async (schema = manifest.schema) => {
    const name = `backup_${randomUUID().replaceAll('-', '')}`
    await admin.exec(`CREATE DATABASE "${name}"`)
    const url = new URL(getTestDatabaseUrl()); url.pathname = `/${name}`
    const db = new PostgresDatabase({ connectionString: url.toString(), schema })
    const objects = S3ObjectStore.fromEnv(testStorageEnvironment(), `test/${randomUUID()}/`)
    cleanups.register(() => releaseAll([() => objects.clearPrefix(), () => objects.close(), () => db.close(), () => dropDatabase(name)]))
    return { db, objects, url: url.toString() }
  }
  const target = await makeTarget()
  const result = await restoreStorageArchive(target.url, target.db, target.objects, archive, [])
  expect(result.validation).toMatchObject({ roomCount: 1, replayCount: 1, replayStepCount: 4, retainedObjectCount: 3 })
  const query = "SELECT state_json FROM rooms WHERE id='recorded'"
  expect(await target.db.prepare(query).get()).toEqual(await fixture.db.prepare(query).get())
  const steps = 'SELECT payload_gzip, frame_hash FROM game_replay_steps ORDER BY step_no'
  expect(await target.db.prepare(steps).all()).toEqual(await fixture.db.prepare(steps).all())
  const room = snapshotToRoom((await new PostgresRoomPersistence(target.db).load('recorded'))!)
  expect(room.session.undoStep().ok).toBe(true); room.session.dispose()
  await expect(restoreStorageArchive(target.url, target.db, target.objects, archive, [])).rejects.toThrow('empty target')
  const erased = await makeTarget()
  const newerLedger = [{ version: 1 as const, entries: [{ version: 1 as const, roomId: 'recorded', reason: 'legal' as const, removedAt: Date.now(), eraseResult: false, assetHashes: [] }], assetTakedowns: [] }]
  expect((await restoreStorageArchive(erased.url, erased.db, erased.objects, archive, newerLedger)).validation.roomCount).toBe(0)
  // Production uses public, whose schema already exists in a newly created DB.
  await target.db.exec('CREATE SCHEMA extensions; ALTER EXTENSION citext SET SCHEMA extensions; DROP SCHEMA public')
  await target.db.exec(`ALTER SCHEMA "${manifest.schema}" RENAME TO public`)
  const publicDb = new PostgresDatabase({ connectionString: target.url })
  cleanups.register(() => publicDb.close())
  await publicDb.exec('ALTER EXTENSION citext SET SCHEMA public; DROP SCHEMA extensions')
  const publicArchive = join(fixture.root, 'public-archive')
  await exportStorageArchive({ connectionString: target.url, db: publicDb, objects: target.objects, root: publicArchive, sourceBuildId: 'test-public-build', mode: 'maintenance', signal: new AbortController().signal })
  const publicTarget = await makeTarget('public')
  expect((await restoreStorageArchive(publicTarget.url, publicTarget.db, publicTarget.objects, publicArchive, [])).validation.replayStepCount).toBe(4)
  // Compose supplies an empty optional URL for self-hosted deployments.
  expect(await validateArchiveInIsolation(publicArchive, {
    ...testStorageEnvironment(), DATABASE_URL: target.url, VALIDATION_DATABASE_URL: '', GAME_BUILD_ID: 'blank-url-check',
  })).toMatchObject({ targetBuildId: 'blank-url-check', roomCount: 1, replayStepCount: 4 })
  // A valid native dump with incomplete resources is refused by target-build validation.
  const incomplete = await makeTarget()
  const index = JSON.parse(await readFile(join(archive, 'archive.json'), 'utf8'))
  index.objects = index.objects.filter((item: { key: string }) => !item.key.endsWith('index.html'))
  await writeFile(join(archive, 'archive.json'), JSON.stringify(index))
  await expect(restoreStorageArchive(incomplete.url, incomplete.db, incomplete.objects, archive, [])).rejects.toThrow(/resource|viewer/i)
  await expect(assertStorageReady(incomplete.db)).rejects.toThrow('has not passed validation')
}, 120000)

it('round-trips an uncompressed directory dump and refuses a changed or extra dump file', async () => {
  const fixture = await storageFixture(); cleanups.register(() => fixture.close())
  const archive = join(fixture.root, 'directory-archive')
  const manifest = await exportStorageArchive({ connectionString: getTestDatabaseUrl(), db: fixture.db, objects: fixture.resources.objects, root: archive,
    sourceBuildId: 'test-build', mode: 'maintenance', databaseFormat: 'directory', signal: new AbortController().signal })
  expect(manifest).toMatchObject({ version: 2, database: { format: 'directory' } })
  expect((await readdir(archive)).sort()).toEqual(['archive.json', 'database', 'objects'])
  const files = (await readdir(join(archive, 'database'))).sort()
  expect(files).toContain('toc.dat')
  expect(manifest.database.files!.map(file => file.name)).toEqual(files)
  expect(directoryDumpDigest(manifest.database.files!)).toEqual({ sha256: manifest.database.sha256, size: manifest.database.size })
  const admin = databaseMaintenance()
  cleanups.register(() => admin.close())
  const makeTarget = async () => {
    const name = `backup_${randomUUID().replaceAll('-', '')}`
    await admin.exec(`CREATE DATABASE "${name}"`)
    const url = new URL(getTestDatabaseUrl()); url.pathname = `/${name}`
    const db = new PostgresDatabase({ connectionString: url.toString(), schema: manifest.schema })
    const objects = S3ObjectStore.fromEnv(testStorageEnvironment(), `test/${randomUUID()}/`)
    cleanups.register(() => releaseAll([() => objects.clearPrefix(), () => objects.close(), () => db.close(), () => dropDatabase(name)]))
    return { db, objects, url: url.toString() }
  }
  const target = await makeTarget()
  expect((await restoreStorageArchive(target.url, target.db, target.objects, archive, [], undefined, { concurrency: 2 })).validation)
    .toMatchObject({ roomCount: 1, replayCount: 1, replayStepCount: 4, retainedObjectCount: 3 })
  const steps = 'SELECT payload_gzip, frame_hash FROM game_replay_steps ORDER BY step_no'
  expect(await target.db.prepare(steps).all()).toEqual(await fixture.db.prepare(steps).all())
  // The counted live check reports exactly what full decoding reports, and still refuses a broken step chain.
  const resources = new ResourceStore(target.db, target.objects)
  expect(await validateStorage(target.db, resources, { replaySteps: 'count' })).toEqual(await validateStorage(target.db, resources))
  await target.db.exec('DELETE FROM game_replay_steps WHERE step_no = 2')
  await expect(validateStorage(target.db, resources, { replaySteps: 'count' })).rejects.toThrow('replay step gap')
  // The data file of one table changes: its digest no longer matches the manifest.
  const data = files.find(name => name !== 'toc.dat')!
  const original = await readFile(join(archive, 'database', data))
  await writeFile(join(archive, 'database', data), Buffer.concat([original, Buffer.from('\n')]))
  const changed = await makeTarget()
  await expect(restoreStorageArchive(changed.url, changed.db, changed.objects, archive, [])).rejects.toThrow('Database archive integrity failure')
  await writeFile(join(archive, 'database', data), original)
  await writeFile(join(archive, 'database', '9999.dat'), 'extra')
  const extra = await makeTarget()
  await expect(restoreStorageArchive(extra.url, extra.db, extra.objects, archive, [])).rejects.toThrow('Database archive integrity failure')
}, 120000)

it('expires restored runtime routes so a new generation can immediately recover the same room', async () => {
  const fixture = await storageFixture(); cleanups.register(() => fixture.close())
  const sourceDirectory = new RoomDirectory(fixture.db)
  await sourceDirectory.register('snapshot-source', 'http://127.0.0.1:5181', 'snapshot-build')
  await sourceDirectory.activate('snapshot-source')
  const sourceRoute = await sourceDirectory.claim('recorded', 'snapshot-source')
  const lease = Date.now() + 3600000
  const allocationId = randomUUID()
  await fixture.db.prepare('INSERT INTO room_allocations(actor_id,allocation_id,room_id,expires_at) VALUES (?,?,?,?)')
    .run('u1', allocationId, 'recorded', lease)
  await fixture.db.prepare('UPDATE app_instances SET lease_until=?').run(lease)
  await fixture.db.prepare('UPDATE room_ownership SET lease_until=?, admission_until=?').run(lease, lease)
  const archive = join(fixture.root, 'online-leases')
  const manifest = await exportStorageArchive({ connectionString: getTestDatabaseUrl(), db: fixture.db,
    objects: fixture.resources.objects, root: archive, sourceBuildId: 'snapshot-build', mode: 'online',
    signal: new AbortController().signal, deadlineEpochMs: Date.now() + 60000 })
  const admin = databaseMaintenance(); cleanups.register(() => admin.close())
  const name = `backup_${randomUUID().replaceAll('-', '')}`
  await admin.exec(`CREATE DATABASE "${name}"`)
  const url = new URL(getTestDatabaseUrl()); url.pathname = `/${name}`
  const target = new PostgresDatabase({ connectionString: url.toString(), schema: manifest.schema })
  const objects = S3ObjectStore.fromEnv(testStorageEnvironment(), `test/${randomUUID()}/`)
  cleanups.register(() => releaseAll([() => objects.clearPrefix(), () => objects.close(), () => target.close(), () => dropDatabase(name)]))
  const restored = await restoreStorageArchive(url.toString(), target, objects, archive, [])
  expect(restored.validation).toMatchObject({ roomCount: 1, replayCount: 1, replayStepCount: 4 })
  expect(await target.prepare('SELECT state_json FROM rooms WHERE id=?').get('recorded'))
    .toEqual(await fixture.db.prepare('SELECT state_json FROM rooms WHERE id=?').get('recorded'))
  expect(await target.prepare('SELECT payload_gzip, frame_hash FROM game_replay_steps ORDER BY step_no').all())
    .toEqual(await fixture.db.prepare('SELECT payload_gzip, frame_hash FROM game_replay_steps ORDER BY step_no').all())
  expect(await target.prepare('SELECT room_id,user_id,player_index,joined_at FROM room_players').all())
    .toEqual([{ room_id: 'recorded', user_id: 'u1', player_index: 0, joined_at: 1 }])
  expect(await target.prepare('SELECT instance_id,status,lease_until FROM app_instances').all())
    .toEqual([{ instance_id: 'snapshot-source', status: 'stopped', lease_until: 0 }])
  expect(await target.prepare('SELECT room_id,instance_id,epoch,status,lease_until,admission_until FROM room_ownership').all())
    .toEqual([{ room_id: 'recorded', instance_id: 'snapshot-source', epoch: 1, status: 'reserved', lease_until: 0, admission_until: 0 }])
  const targetDirectory = new RoomDirectory(target)
  await targetDirectory.register('restored-target', 'http://127.0.0.1:5181', 'next-build')
  await targetDirectory.activate('restored-target')
  const targetRoute = await targetDirectory.claim('recorded', 'restored-target')
  expect(targetRoute).toEqual({
    roomId: 'recorded', owner: { instanceId: 'restored-target', epoch: sourceRoute.owner.epoch + 1 }, wsPath: '/nodes/restored-target/ws',
  })
  expect(await targetDirectory.allocate('u1', allocationId)).toEqual({ ...targetRoute, allocationId })
  expect(await fixture.db.prepare('SELECT status,lease_until FROM app_instances').get()).toEqual({ status: 'ready', lease_until: lease })
})

it('cancels a maintenance native dump and waits for its child to stop before rejecting', async () => {
  const fixture = await storageFixture(); cleanups.register(() => fixture.close())
  const bin = join(fixture.root, 'bin'), ready = join(fixture.root, 'dump-child.json')
  await mkdir(bin)
  await writeFile(join(bin, 'pg_dump'), `#!/usr/bin/env node
const {writeFileSync} = require('node:fs')
process.on('SIGTERM', () => {})
writeFileSync(${JSON.stringify(ready)}, JSON.stringify({pid:process.pid, configuration:process.env.PGSERVICEFILE}))
setInterval(() => {}, 1000)
`, { mode: 0o700 })
  vi.stubEnv('PG_CLIENT_MODE', 'local')
  vi.stubEnv('PATH', `${bin}:${process.env.PATH ?? ''}`)
  const controller = new AbortController()
  const archive = join(fixture.root, 'cancelled-archive')
  const capture = exportStorageArchive({ connectionString: getTestDatabaseUrl(), db: fixture.db,
    objects: fixture.resources.objects, root: archive, sourceBuildId: 'cancelled-build', mode: 'maintenance', signal: controller.signal })
  let child: { pid: number; configuration: string } | undefined
  cleanups.register(async () => {
    controller.abort(new Error('test cleanup'))
    if (child) { try { process.kill(child.pid, 'SIGKILL') } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ESRCH') throw error
    } }
    await capture.catch(() => {})
  })
  await vi.waitFor(async () => {
    const value: unknown = JSON.parse(await readFile(ready, 'utf8'))
    if (!value || typeof value !== 'object' || !('pid' in value) || typeof value.pid !== 'number'
      || !('configuration' in value) || typeof value.configuration !== 'string') throw new Error('Invalid native dump identity')
    child = { pid: value.pid, configuration: value.configuration }
  }, { timeout: 10000 })
  if (!child) throw new Error('Native dump did not start')
  const running = child
  expect(process.kill(running.pid, 0)).toBe(true)
  const cancelled = Promise.race([capture, new Promise<never>((_, reject) => {
    const timer = setTimeout(() => reject(new Error('Maintenance dump ignored cancellation')), 5000)
    timer.unref()
  })])
  controller.abort(new Error('cancel maintenance dump'))
  await expect(cancelled).rejects.toThrow('cancel maintenance dump')
  expect(() => process.kill(running.pid, 0)).toThrow()
  await expect(readFile(running.configuration)).rejects.toMatchObject({ code: 'ENOENT' })
  expect((await readdir(archive)).filter(name => name.startsWith('.pg-client-'))).toEqual([])
})

it('does not leave database service credentials when the dump deadline has expired', async () => {
  const fixture = await storageFixture(); cleanups.register(() => fixture.close())
  const before = new Set((await readdir(tmpdir())).filter(name => name.startsWith('agricola-pg-client-')))
  vi.stubEnv('BACKUP_DEADLINE_EPOCH_MS', String(Date.now() - 1))
  const archive = join(fixture.root, 'expired-archive')
  await expect(exportStorageArchive({ connectionString: getTestDatabaseUrl(), db: fixture.db,
    objects: fixture.resources.objects, root: archive, sourceBuildId: 'expired-build', mode: 'maintenance', signal: new AbortController().signal }))
    .rejects.toThrow('Backup deadline exceeded')
  expect((await readdir(tmpdir())).filter(name => name.startsWith('agricola-pg-client-') && !before.has(name))).toEqual([])
  expect((await readdir(archive)).filter(name => name.startsWith('.pg-client-'))).toEqual([])
})

it.each(['custom', 'directory'] as const)('leaves Replay packages out of a %s dump and queues them again after a restore', async databaseFormat => {
  const fixture = await storageFixture(); cleanups.register(() => fixture.close())
  const day = 24 * 60 * 60 * 1000, now = Date.now()
  const games = {
    ready: { status: 'ready', context: 'available', endedAt: now - 6 * day },
    running: { status: 'running', context: 'available', endedAt: now },
    failed: { status: 'failed', context: 'available', endedAt: now },
    // Past seven days, but the hourly sweep has not marked it yet.
    old: { status: 'ready', context: 'available', endedAt: now - 8 * day },
    oldQueued: { status: 'queued', context: 'available', endedAt: now - 8 * day },
    oldMissing: { status: null, context: 'available', endedAt: now - 8 * day },
    missing: { status: null, context: 'available', endedAt: now },
    expired: { status: 'ready', context: 'expired', endedAt: now },
    removed: { status: 'ready', context: 'available', endedAt: now },
  }
  for (const [roomId, game] of Object.entries(games)) {
    await fixture.db.prepare("INSERT INTO game_contexts (room_id, lifecycle, replay_status, created_at, updated_at) VALUES (?, 'completed', ?, 1, 1)").run(roomId, game.context)
    await fixture.db.prepare(`INSERT INTO game_replays SELECT (jsonb_populate_record(replay, @header::jsonb)).* FROM game_replays AS replay WHERE room_id = 'recorded'`)
      .run({ header: JSON.stringify({ room_id: roomId, status: 'completed', completed_at: game.endedAt, package_version: 1 }) })
    await fixture.db.prepare(`INSERT INTO game_replay_steps SELECT (jsonb_populate_record(step, @row::jsonb)).* FROM game_replay_steps AS step WHERE room_id = 'recorded'`)
      .run({ row: JSON.stringify({ room_id: roomId }) })
    if (!game.status) continue
    await fixture.db.prepare(`INSERT INTO replay_package_jobs (room_id, package_version, status, attempts, queued_at, available_at, claim_id)
      VALUES (?, 1, ?, 2, 1, 1, ?)`).run(roomId, game.status, game.status === 'running' ? 'claim' : null)
    await fixture.db.prepare("INSERT INTO replay_packages VALUES (?, 1, '{}', 1)").run(roomId)
    await fixture.db.prepare("INSERT INTO replay_package_segments VALUES (?, 0, 'hash', ?)").run(roomId, Buffer.from('package'))
  }
  const root = join(fixture.root, `packages-${databaseFormat}`)
  const manifest = await exportStorageArchive({ connectionString: getTestDatabaseUrl(), db: fixture.db, objects: fixture.resources.objects, root,
    sourceBuildId: 'test-build', mode: 'maintenance', databaseFormat, signal: new AbortController().signal })
  const name = `backup_${randomUUID().replaceAll('-', '')}`
  const admin = databaseMaintenance()
  try { await admin.exec(`CREATE DATABASE "${name}"`) } finally { await admin.close() }
  const url = new URL(getTestDatabaseUrl()); url.pathname = `/${name}`
  const db = new PostgresDatabase({ connectionString: url.toString(), schema: manifest.schema })
  const objects = S3ObjectStore.fromEnv(testStorageEnvironment(), `test/${randomUUID()}/`)
  cleanups.register(() => releaseAll([() => objects.clearPrefix(), () => objects.close(), () => db.close(), () => dropDatabase(name)]))
  const ledger = [{ version: 1 as const, entries: [{ version: 1 as const, roomId: 'removed', reason: 'legal' as const, removedAt: now, eraseResult: false, assetHashes: [] }], assetTakedowns: [] }]
  expect((await restoreStorageArchive(url.toString(), db, objects, root, ledger)).validation.replayCount).toBe(9)
  for (const table of ['replay_packages', 'replay_package_segments']) {
    expect(await db.prepare(`SELECT 1 FROM ${table}`).get()).toBeUndefined()
  }
  expect(await queueMissingReplayPackages(db)).toBe(1)
  const jobs = await db.prepare('SELECT room_id, status, attempts FROM replay_package_jobs ORDER BY room_id').all()
  expect(jobs).toEqual([
    { room_id: 'failed', status: 'failed', attempts: 2 },
    { room_id: 'missing', status: 'queued', attempts: 0 },
    { room_id: 'ready', status: 'queued', attempts: 0 },
    { room_id: 'running', status: 'queued', attempts: 0 },
  ])
}, 120000)
