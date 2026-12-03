import * as database from '../db'
import type { QueryResultRow } from 'pg'
import { GameSession } from '../game/authoritative-session'
import { BugReportStore, TokenCipher } from '../bug-report/bug-report-store'
import { handleBugReportRoute } from '../bug-report-routes'
import { createServer, type Server } from 'node:http'
import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestDatabase } from './_helpers/postgres'
import { testStorageEnvironment } from './_helpers/objects'
import { ResourceStore } from '../storage/resource-store'
import { S3ObjectStore, objectHash } from '../storage/s3-store'
import { ReplayResources } from '../storage/replay-resources'
import { ReplayStore } from '../game/replay-store'
import { queueReplayPackage } from '../game/replay-package/job-store'
import { ReplayPackageScheduler } from '../game/replay-package/scheduler'
import { ReplayPackageStore } from '../game/replay-package/package-store'
import { expirePrereleaseReplay, removeReplay } from '../game/replay-removal'
import type { ReplayPackageManifest } from '../../shared/replay-package/format'
import { encodeReplayFrame } from '../game/replay-codec'
import { handleReplayRoute, ReplayBuildGate, ReplayReadLimiter, SEGMENT_READ_LIMIT_PER_MINUTE } from '../replay-routes'
import { BROWSER_AUTH_HEADER, BROWSER_AUTH_VERSION } from '../../shared/contract/browser-auth'
import { PRERELEASE_BUILD_HEADER, PRERELEASE_GENERATION_HEADER } from '../../shared/contract/prerelease-runtime'

const fixture = vi.hoisted(() => {
  const runtime = { buildId: 'a'.repeat(40), generationId: '11111111-2222-4333-8444-555555555555', appOrigin: 'https://pre.example.test',
    formalAppOrigin: 'https://formal.example.test', formalApiBase: 'https://api.example.test', targetId: 'pre' }
  let active = true
  const service = { runtime, resolve: async (token: string) => active && token === 'pre-session' ? { user: { id: 'u1', username: 'u1', displayName: 'One', isAdmin: false }, validUntil: Date.now() + 1000 } : null,
    cachedAuthorized: (token: string) => active && token === 'pre-session', status: () => 'expired' }
  return { runtime, service, authorize(value: boolean) { active = value } }
})
vi.mock('../prerelease-sessions', () => ({ getPrereleaseSessions: () => fixture.service, readPrereleaseRuntime: () => fixture.runtime }))
import { requirePrereleaseRequest } from '../prerelease-routes'

let reportEncryptionAvailable = true
let resources: ReplayResources, store: ReplayStore, server: Server, origin: string, buildId: string, assetHash: string, frameHash: string
const image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const headers = () => ({ origin: fixture.runtime.appOrigin, cookie: '__Host-oa-pre-session=pre-session',
  [BROWSER_AUTH_HEADER]: String(BROWSER_AUTH_VERSION), [PRERELEASE_BUILD_HEADER]: fixture.runtime.buildId,
  [PRERELEASE_GENERATION_HEADER]: fixture.runtime.generationId })
const read = (path: string, extra: Record<string, string> = {}) => fetch(origin + path, { headers: { ...headers(), ...extra } })

beforeEach(async () => {
  vi.stubEnv('RELEASE_CHANNEL', 'prerelease')
  fixture.authorize(true)
  reportEncryptionAvailable = true
  const db = await createTestDatabase()
  resources = new ReplayResources(new ResourceStore(db, S3ObjectStore.fromEnv(testStorageEnvironment(), `test/${randomUUID()}/`)))
  store = new ReplayStore(db)
  vi.spyOn(database,'getDb').mockReturnValue(db)
  const reports = {db,resources,store:new BugReportStore(db,new TokenCipher('test',new Map([['test',Buffer.alloc(32,7)]]))),delivery:null,github:null}
  const html = Buffer.from('<main>Frozen viewer</main>')
  const manifest = Buffer.from(JSON.stringify({ entrypoint: 'index.html', files: { 'index.html': objectHash(html) }, bridge: { protocolVersion: 1, replaySchemaVersions: [1] } }))
  buildId = objectHash(manifest)
  await resources.storage.stage(`replay-viewers/${buildId}/index.html`, html, 'text/html')
  await resources.publishViewer(buildId, manifest)
  assetHash = objectHash(image)
  await resources.storage.stage(`replay-assets/${assetHash}`, image, 'image/png')
  await resources.storage.reference('replay', 'room-1', [`replay-assets/${assetHash}`])
  await db.prepare("INSERT INTO game_contexts(room_id,lifecycle,replay_status,created_at,updated_at) VALUES ('room-1','completed','available',?,?)").run(Date.now(),Date.now())
  await db.prepare("INSERT INTO game_replays(room_id,schema_version,viewer_build_id,game_build_id,status,latest_step_no,missing_prefix,custom_cards_json,created_at,completed_at) VALUES ('room-1',1,?,?,'completed',0,0,?,?,?)")
    .run(buildId, 'a'.repeat(40), JSON.stringify([{ cardType: 'minor', cardJson: { id: 'CUSTOM_1', name: 'Custom', deck: 'X', number: 1 }, artUrl: `/replay-assets/${assetHash}` }]),Date.now(),Date.now())
  const encoded = encodeReplayFrame({ frame: { round: 1, players: [{ id: 'p1', name: 'One' }], log: [] }, previousFrame: null, stepNo: 0, previousCheckpointStepNo: 0 })
  frameHash = encoded.frameHash
  await db.prepare("INSERT INTO game_replay_steps(room_id,step_no,room_version,checkpoint_step_no,player_index,command_type,intent_json,payload_kind,payload_gzip,frame_hash,created_at) VALUES ('room-1',0,0,0,NULL,'initial','{}',?,?,?,?)")
    .run(encoded.payloadKind, encoded.payloadGzip, encoded.frameHash, Date.now())
  const replayOptions = {
    resources,
    packages: new ReplayPackageStore(db),
    limiter: new ReplayReadLimiter(),
    segmentLimiter: new ReplayReadLimiter(SEGMENT_READ_LIMIT_PER_MINUTE),
    gate: new ReplayBuildGate(),
  }
  server = createServer((req,res) => { void (async () => {
    if (!await requirePrereleaseRequest(req,res)) return
    if (await handleReplayRoute(req, res, store, replayOptions)) return
    if (await handleBugReportRoute(req,res,reportEncryptionAvailable ? reports : null,{id:'u1',username:'u1',displayName:'One'},false,{db,resources})) return
    res.writeHead(404); res.end()
  })().catch(error => { res.writeHead(500); res.end(String(error)) }) })
  await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('missing HTTP fixture')
  origin = `http://127.0.0.1:${address.port}`
  fixture.runtime.appOrigin = `https://127.0.0.1:${address.port}`
})
afterEach(async () => {
  vi.restoreAllMocks(); vi.unstubAllEnvs()
  await new Promise<void>((resolve,reject) => server.close(error => error ? reject(error) : resolve()))
  await resources.storage.objects.clearPrefix(); resources.storage.objects.close(); await resources.storage.db.close()
})

describe('private prerelease replay HTTP against PostgreSQL and S3', () => {
  it('reads the bound archive and room-owned image without public caching or conditional/Range bypass', async () => {
    for (const path of ['/manifest','/segments/0',`/anchors/0?frame=${frameHash}`,`/assets/${assetHash}`]) {
      const result = await read('/api/v1/replays/room-1'+path, { 'if-none-match': '*', range: 'bytes=0-3' })
      expect(result.status,path).toBe(200)
      expect(result.headers.get('cache-control')).toBe('no-store')
      expect(result.headers.get('etag')).toBeNull()
      expect(result.headers.get('access-control-allow-origin')).toBeNull()
      if (path.startsWith('/assets')) expect(Buffer.from(await result.arrayBuffer())).toEqual(image)
      else expect(await result.json()).toMatchObject({ ok: true, roomId: 'room-1', viewerBuildId: buildId })
    }
    expect((await read(`/replay-assets/${assetHash}`)).status).toBe(403)
    await resources.storage.reference('replay','room-2',[`replay-assets/${assetHash}`])
    await resources.storage.release('replay','room-1')
    expect((await read(`/api/v1/replays/room-1/assets/${assetHash}`)).status).toBe(403)
  })

  it('rejects unauthenticated, wrong build/generation and revoked requests before any resource read', async () => {
    const spy = vi.spyOn(resources.storage,'read')
    for (const extra of [{cookie:''},{[PRERELEASE_BUILD_HEADER]:'b'.repeat(40)},{[PRERELEASE_GENERATION_HEADER]:'99999999-2222-4333-8444-555555555555'}]) {
      const result = await read(`/api/v1/replays/room-1/assets/${assetHash}`, {...extra,'if-none-match':'*',range:'bytes=0-3'})
      expect([401,426]).toContain(result.status)
      expect(result.headers.get('cache-control')).toBe('no-store')
    }
    fixture.authorize(false)
    expect((await read('/api/v1/replays/room-1/manifest')).status).toBe(403)
    expect(spy).not.toHaveBeenCalled()
  })

  it('suppresses a slow S3 success when the source is revoked before bytes leave', async () => {
    let entered = () => {}, release = () => {}
    const reached = new Promise<void>(resolve => { entered = resolve })
    const wait = new Promise<void>(resolve => { release = resolve })
    const original = resources.storage.objects.get.bind(resources.storage.objects)
    vi.spyOn(resources.storage.objects,'get').mockImplementation(async key => {
      const result = await original(key)
      if (key === `replay-assets/${assetHash}`) { entered(); await wait }
      return result
    })
    const pending = read(`/api/v1/replays/room-1/assets/${assetHash}`)
    await reached
    fixture.authorize(false)
    release()
    const result = await pending
    expect(result.status).toBe(403)
    expect(result.headers.get('cache-control')).toBe('no-store')
    expect(await result.json()).toEqual({ ok:false, code:'prerelease_access_expired' })
  })

  it('refuses an old frozen viewer without bridge support and retains the original objects', async () => {
    const html = Buffer.from('<main>Old viewer</main>')
    const bytes = Buffer.from(JSON.stringify({entrypoint:'index.html',files:{'index.html':createHash('sha256').update(html).digest('hex')}}))
    const oldBuild = objectHash(bytes)
    await resources.storage.stage(`replay-viewers/${oldBuild}/index.html`,html,'text/html')
    await resources.publishViewer(oldBuild,bytes)
    await resources.storage.db.prepare("UPDATE game_replays SET viewer_build_id = ? WHERE room_id = 'room-1'").run(oldBuild)
    const result = await read('/api/v1/replays/room-1/manifest')
    expect(result.status).toBe(503)
    expect(await result.json()).toMatchObject({ok:false,code:'viewer_unavailable'})
    expect((await resources.storage.read(`replay-viewers/${oldBuild}/index.html`))?.body).toEqual(html)
  })
  it.each([true,false])('keeps Evidence Anchor, participant and expiry checks with report encryption %s', async encrypted => {
    reportEncryptionAvailable = encrypted
    const db = resources.storage.db, now = Date.now()
    await db.prepare("INSERT INTO users(id,username,display_name,password_hash,created_at) VALUES ('u1','u1','One','hash',?)").run(now)
    await db.prepare("INSERT INTO rooms(id,created_by,state_json,status,version,created_at,updated_at) VALUES ('room-1','u1','{}','playing',0,?,?)").run(now,now)
    await db.prepare("INSERT INTO room_players(room_id,user_id,player_index,joined_at) VALUES ('room-1','u1',0,?)").run(now)
    await db.prepare("UPDATE game_contexts SET lifecycle='active' WHERE room_id='room-1'").run()
    const session = new GameSession(42,undefined,{playerCount:2})
    const encoded = encodeReplayFrame({frame:JSON.parse(JSON.stringify(session.buildSyncPayload(session.getState(),[],'debug').state)),previousFrame:null,stepNo:0,previousCheckpointStepNo:0})
    session.dispose()
    await db.prepare("UPDATE game_replay_steps SET payload_kind=?,payload_gzip=?,frame_hash=? WHERE room_id='room-1'").run(encoded.payloadKind,encoded.payloadGzip,encoded.frameHash)
    await db.prepare("INSERT INTO bug_reports(submission_id,reporter_user_id,room_id,player_index,lifecycle,room_version,step_no,frame_hash,status,submitted_at,evidence_expires_at,created_at,updated_at) VALUES ('reported','u1','room-1',0,'active',0,0,?,'submitted',?,?,?,?)")
      .run(encoded.frameHash,now,now+60_000,now,now)
    const evidence = await read(`/api/v1/game-contexts/room-1/evidence/0?frame=${encoded.frameHash}`)
    expect(evidence.status).toBe(200)
    expect(await evidence.json()).toMatchObject({ok:true,kind:'reportedEvidence',perspective:'p1'})
    const path = `/api/v1/game-contexts/room-1/evidence/0/assets/${assetHash}?frame=${encoded.frameHash}`
    const response = await read(path,{'if-none-match':'*',range:'bytes=0-1'})
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(Buffer.from(await response.arrayBuffer())).toEqual(image)
    const prepare = db.prepare.bind(db)
    for (const fault of ['deadline','seat','anchor','removed-before-frame','removed'] as const) {
      const delayed = vi.spyOn(db,'prepare').mockImplementation(sql => {
        const statement = prepare(sql)
        if (fault === 'removed-before-frame' && sql.includes('SELECT c.lifecycle, c.removal_reason')) {
          const get = statement.get
          statement.get = async <Row extends QueryResultRow = QueryResultRow>(...values: unknown[]): Promise<Row | undefined> => {
            await prepare("UPDATE game_contexts SET lifecycle='removed' WHERE room_id='room-1'").run()
            return get<Row>(...values)
          }
        }
        if (sql.includes('SELECT step_no, checkpoint_step_no, payload_kind, payload_gzip, frame_hash')) {
          const all = statement.all
          statement.all = async <Row extends QueryResultRow = QueryResultRow>(...values: unknown[]): Promise<Row[]> => {
            const rows = await all<Row>(...values)
            if (fault === 'deadline') await prepare("UPDATE bug_reports SET evidence_expires_at=0 WHERE submission_id='reported'").run()
            if (fault === 'seat') await prepare("DELETE FROM room_players WHERE room_id='room-1'").run()
            if (fault === 'anchor') await prepare("UPDATE bug_reports SET submitted_at=NULL WHERE submission_id='reported'").run()
            if (fault === 'removed') await prepare("UPDATE game_contexts SET lifecycle='removed' WHERE room_id='room-1'").run()
            return rows
          }
        }
        return statement
      })
      const changedDuringRead = await read(`/api/v1/game-contexts/room-1/evidence/0?frame=${encoded.frameHash}`)
      delayed.mockRestore()
      const expected = {deadline:{status:503,code:'replay_segment_unavailable'},seat:{status:403,code:'not_participant'},anchor:{status:409,code:'anchor_mismatch'},'removed-before-frame':{status:410,code:'context_removed'},removed:{status:410,code:'context_removed'}}[fault]
      expect(changedDuringRead.status,fault).toBe(expected.status)
      const body = await changedDuringRead.json()
      expect(body,fault).toMatchObject({ok:false,code:expected.code})
      expect(body).not.toHaveProperty('frame')
      await db.prepare("UPDATE bug_reports SET evidence_expires_at=?,submitted_at=? WHERE submission_id='reported'").run(now+60_000,now)
      await db.prepare("UPDATE game_contexts SET lifecycle='active' WHERE room_id='room-1'").run()
      if (fault === 'seat') await db.prepare("INSERT INTO room_players(room_id,user_id,player_index,joined_at) VALUES ('room-1','u1',0,?)").run(now)
    }
    const readAsset=resources.asset.bind(resources)
    const removedAfterRead=vi.spyOn(resources,'asset').mockImplementation(async (...args)=>{
      const object=await readAsset(...args)
      await resources.storage.release('replay','room-1')
      return object
    })
    const erasedImage=await read(path)
    removedAfterRead.mockRestore()
    expect(erasedImage.status).toBe(503)
    expect(await erasedImage.json()).toMatchObject({ok:false,code:'replay_segment_unavailable'})
    expect((await read(path.replace(encoded.frameHash,'0'.repeat(64)))).status).toBe(409)
    expect((await read('/api/v1/replays/room-1/manifest')).status).toBe(409)
    await db.prepare("UPDATE bug_reports SET submitted_at=NULL WHERE submission_id='reported'").run()
    expect((await read(path)).status).toBe(409)
    await db.prepare("UPDATE bug_reports SET submitted_at=?,evidence_expires_at=0 WHERE submission_id='reported'").run(now)
    expect((await read(path)).status).toBe(503)
    await db.prepare("UPDATE bug_reports SET evidence_expires_at=? WHERE submission_id='reported'").run(now+60_000)
    await db.prepare("DELETE FROM room_players WHERE room_id='room-1'").run()
    expect((await read(path)).status).toBe(403)
  })

  it.each(['corrupt','removed'])('refuses %s referenced image bytes before conditional responses', async mode => {
    const key = `replay-assets/${assetHash}`
    if (mode === 'corrupt') {
      const current = await resources.storage.objects.get(key)
      if (!current) throw new Error('fixture image missing')
      await resources.storage.objects.replace(key,Buffer.from('tampered'),current.etag)
    } else {
      await resources.storage.ledger.append({version:1,entries:[],assetTakedowns:[{hash:assetHash,reason:'moderation',removedAt:Date.now()}]})
      await resources.storage.blockHash(assetHash)
    }
    const result = await read(`/api/v1/replays/room-1/assets/${assetHash}`,{'if-none-match':'*',range:'bytes=0-1'})
    expect(result.status).toBe(mode === 'corrupt' ? 503 : 403)
    expect(result.headers.get('cache-control')).toBe('no-store')
    expect(result.headers.get('etag')).toBeNull()
    expect(await result.text()).not.toContain(image.toString())
  })

  it('denies image bytes removed after their S3 read while the final archive fence is pending', async () => {
    const original=store.archiveUnavailable.bind(store)
    vi.spyOn(store,'archiveUnavailable').mockImplementation(async roomId=>{
      const result=await original(roomId)
      await resources.storage.ledger.append({version:1,entries:[],assetTakedowns:[{hash:assetHash,reason:'moderation',removedAt:Date.now()}]})
      await resources.storage.blockHash(assetHash)
      return result
    })
    const response=await read(`/api/v1/replays/room-1/assets/${assetHash}`)
    expect(response.status).toBe(403)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toMatchObject({ok:false,code:'not_participant'})
  })

  it('rechecks the original archive deadline after a slow image read', async () => {
    const original = resources.storage.objects.get.bind(resources.storage.objects)
    vi.spyOn(resources.storage.objects,'get').mockImplementation(async key => {
      const object = await original(key)
      if (key === `replay-assets/${assetHash}`) await resources.storage.db.prepare("UPDATE game_replays SET completed_at=? WHERE room_id='room-1'").run(Date.now()-30*86_400_000)
      return object
    })
    const result = await read(`/api/v1/replays/room-1/assets/${assetHash}`)
    expect(result.status).toBe(410)
    expect(await result.json()).toMatchObject({ok:false,code:'context_expired'})
  })

  describe('of a game with a locked package', () => {
    let packageViewer: string, manifestPath: string, segmentPath: string, manifest: ReplayPackageManifest
    const root = '/api/v1/replays/room-1/package'
    const publish = async (viewer: object) => {
      const html = Buffer.from('<main>Package viewer</main>')
      const bytes = Buffer.from(JSON.stringify({ entrypoint: 'index.html', files: { 'index.html': objectHash(html) }, ...viewer }))
      const id = objectHash(bytes)
      await resources.storage.stage(`replay-viewers/${id}/index.html`, html, 'text/html')
      await resources.publishViewer(id, bytes)
      return id
    }
    const bridge = { protocolVersion: 1, replaySchemaVersions: [1] }
    beforeEach(async () => {
      const db = resources.storage.db
      packageViewer = await publish({ replayPackageVersion: 1, bridge: { ...bridge, replayPackageVersions: [1] } })
      await db.prepare("UPDATE game_replays SET viewer_build_id=?, package_version=1 WHERE room_id='room-1'").run(packageViewer)
      await queueReplayPackage(db, 'room-1')
      manifestPath = `${root}/manifest`
    })
    const build = async () => {
      await new ReplayPackageScheduler(resources.storage.db, 'test').runDue()
      const response = await read(manifestPath)
      expect(response.status).toBe(200)
      manifest = await response.json() as ReplayPackageManifest
      segmentPath = `${root}/segments/0/${manifest.segments[0]!.contentHash}`
    }
    const refused = async (status: number, code: string, paths = [manifestPath, segmentPath]) => {
      for (const path of paths) {
        const response = await read(path, { 'if-none-match': '*', range: 'bytes=0-3' })
        expect(response.status, path).toBe(status)
        expect(response.headers.get('cache-control')).toBe('no-store')
        expect(response.headers.get('access-control-allow-origin')).toBeNull()
        expect(await response.json()).toMatchObject({ ok: false, code })
      }
    }

    it('answers preparing with a wait time, then serves both without caching, conditional reads or CORS', async () => {
      const preparing = await read(manifestPath)
      expect(preparing.status).toBe(503)
      expect(preparing.headers.get('retry-after')).toBe('10')
      expect(await preparing.json()).toMatchObject({ ok: false, code: 'replay_preparing' })
      await build()
      expect(manifest).toMatchObject({ kind: 'replayPackageManifest', roomId: 'room-1', viewerBuildId: packageViewer, customCards: [{ artUrl: `/replay-assets/${assetHash}` }] })
      for (const path of [manifestPath, segmentPath]) {
        const response = await read(path, { 'if-none-match': `"${manifest.segments[0]!.contentHash}"`, range: 'bytes=0-3' })
        expect(response.status).toBe(200)
        expect(response.headers.get('cache-control')).toBe('no-store')
        expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin')
        expect(response.headers.get('etag')).toBeNull()
        expect(response.headers.get('access-control-allow-origin')).toBeNull()
        const text = await response.text()
        if (path === segmentPath) {
          expect(text).toHaveLength(manifest.segments[0]!.uncompressedBytes)
          expect(text).not.toContain('One')
        }
      }
      const image = await read(`/api/v1/replays/room-1/assets/${assetHash}`)
      expect(image.status).toBe(200)
      expect((await read(`/replay-assets/${assetHash}`)).status).toBe(403)
    })

    it('refuses requests without a session, Beta access, the current build or generation before any read', async () => {
      await build()
      const rows = vi.spyOn(ReplayPackageStore.prototype, 'manifest'), bytes = vi.spyOn(ReplayPackageStore.prototype, 'segment')
      for (const path of [manifestPath, segmentPath]) {
        for (const extra of [{ cookie: '' }, { [PRERELEASE_BUILD_HEADER]: 'b'.repeat(40) }, { [PRERELEASE_GENERATION_HEADER]: '99999999-2222-4333-8444-555555555555' }]) {
          const response = await read(path, extra)
          expect([401, 426]).toContain(response.status)
          expect(response.headers.get('cache-control')).toBe('no-store')
        }
        fixture.authorize(false)
        expect((await read(path)).status).toBe(403)
        fixture.authorize(true)
      }
      expect(rows).not.toHaveBeenCalled()
      expect(bytes).not.toHaveBeenCalled()
    })

    it('holds back a segment when access is lost while it is read', async () => {
      await build()
      const original = ReplayPackageStore.prototype.segment
      vi.spyOn(ReplayPackageStore.prototype, 'segment').mockImplementation(async function (this: ReplayPackageStore, ...args) {
        const stored = await original.apply(this, args)
        fixture.authorize(false)
        return stored
      })
      const response = await read(segmentPath)
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({ ok: false, code: 'prerelease_access_expired' })
    })

    it('holds back a segment when its archive is removed while it is read', async () => {
      await build()
      const original = ReplayPackageStore.prototype.segment
      vi.spyOn(ReplayPackageStore.prototype, 'segment').mockImplementation(async function (this: ReplayPackageStore, ...args) {
        const stored = await original.apply(this, args)
        await resources.storage.db.prepare("UPDATE game_contexts SET lifecycle='removed' WHERE room_id='room-1'").run()
        return stored
      })
      await refused(410, 'context_removed', [segmentPath])
    })

    it('refuses a forged hash, another segment number and malformed paths', async () => {
      await build()
      const hash = manifest.segments[0]!.contentHash
      await refused(503, 'replay_segment_unavailable', [`${root}/segments/0/${'0'.repeat(64)}`, `${root}/segments/1/${hash}`])
      for (const path of [`${root}/segments/0`, `${root}/segments/00/${hash}`, `${root}/segments/0/${hash.slice(1)}`, `${root}/other`, root]) {
        expect((await read(path)).status, path).toBe(403)
      }
    })

    it.each([
      ['reads packages but not through the bridge', { replayPackageVersion: 1, bridge }],
      ['has no bridge', { replayPackageVersion: 1 }],
      ['reads another package version', { replayPackageVersion: 2, bridge: { ...bridge, replayPackageVersions: [2] } }],
    ])('refuses a viewer build that %s', async (_name, viewer) => {
      await build()
      await resources.storage.db.prepare("UPDATE game_replays SET viewer_build_id=? WHERE room_id='room-1'").run(await publish(viewer))
      await refused(503, 'viewer_unavailable')
    })

    it('refuses like v1 and deletes the package when the archive reaches its 30 days', async () => {
      await build()
      const db = resources.storage.db
      await db.prepare("UPDATE game_replays SET completed_at=? WHERE room_id='room-1'").run(Date.now() - 30 * 86_400_000)
      await refused(410, 'context_expired', [manifestPath, segmentPath, '/api/v1/replays/room-1/manifest'])
      expect(await expirePrereleaseReplay(db, { roomId: 'room-1', resources: resources.storage })).toBe(true)
      for (const table of ['replay_package_jobs', 'replay_packages', 'replay_package_segments', 'game_replay_steps']) {
        expect(await db.prepare(`SELECT room_id FROM ${table} WHERE room_id='room-1'`).all()).toEqual([])
      }
      await refused(410, 'context_removed')
    })

    it('refuses and deletes an erased package', async () => {
      await build()
      await removeReplay(resources.storage.db, { roomId: 'room-1', reason: 'legal', resources: resources.storage, eraseResult: true })
      await refused(410, 'context_removed')
      expect(await resources.storage.db.prepare('SELECT room_id FROM replay_package_segments').all()).toEqual([])
    })
  })
})
