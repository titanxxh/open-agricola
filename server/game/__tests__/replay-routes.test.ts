import { createHash, randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { EventEmitter } from 'node:events'
import { Writable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleReplayRoute, ReplayBuildGate, ReplayReadLimiter } from '../../replay-routes.ts'
import type { ReplayPackageStore } from '../replay-package/package-store.ts'
import type { ReplayStore } from '../replay-store.ts'

import { createTestDatabase } from '../../__tests__/_helpers/postgres'
import { testStorageEnvironment } from '../../__tests__/_helpers/objects'
import { S3ObjectStore } from '../../storage/s3-store'
import { ResourceStore } from '../../storage/resource-store'
import { ReplayResources } from '../../storage/replay-resources'
import { createInitialState } from '../../../shared/session/state-bootstrap'
import { serializeState } from '../../../shared/session/serialization'
import type { ReplaySegment } from '../../../shared/contract/protocol/replay'

type CapturedResponse = {
  status: number
  headers: Record<string, string>
  body: Buffer
}

const response = (): { captured: CapturedResponse; res: ServerResponse } => {
  const captured: CapturedResponse = {
    status: 0,
    headers: {},
    body: Buffer.alloc(0),
  }
  const res = Object.assign(new EventEmitter(), {
    writableFinished: false,
    writeHead(status: number, headers: Record<string, string>) {
      captured.status = status
      captured.headers = headers
      return res
    },
    end(body?: string | Buffer) {
      captured.body = Buffer.isBuffer(body)
        ? body
        : Buffer.from(body ?? '')
      res.writableFinished = true
      res.emit('close')
      return res
    },
  })
  return { captured, res: res as unknown as ServerResponse }
}

const deferred = <T>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

const segmentResponse = (buildId: string, checkpointStepNo = 0): ReplaySegment => ({
  ok: true,
  kind: 'replaySegment',
  apiVersion: 1,
  roomId: 'room-1',
  schemaVersion: 1,
  viewerBuildId: buildId,
  checkpointStepNo,
  steps: [],
})

const streamingResponse = (): {
  captured: CapturedResponse
  res: ServerResponse
  done: Promise<void>
} => {
  const captured: CapturedResponse = {
    status: 0,
    headers: {},
    body: Buffer.alloc(0),
  }
  const chunks: Buffer[] = []
  const stream = new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      callback()
    },
  })
  Object.assign(stream, {
    writeHead(status: number, headers: Record<string, string>) {
      captured.status = status
      captured.headers = headers
      return this
    },
  })
  return {
    captured,
    res: stream as unknown as ServerResponse,
    done: new Promise((resolve) => {
      stream.on('finish', () => {
        captured.body = Buffer.concat(chunks)
        resolve()
      })
    }),
  }
}

const request = (
  url: string,
  headers: Record<string, string> = {},
): IncomingMessage => ({
  method: 'GET',
  url,
  headers: { host: 'localhost', ...headers },
  socket: { remoteAddress: '127.0.0.1' },
} as unknown as IncomingMessage)

describe('public replay routes', () => {
  let resources: ReplayResources
  let buildId: string
  let store: ReplayStore

  beforeEach(async () => {
    const objects = S3ObjectStore.fromEnv(testStorageEnvironment(), `test/${randomUUID()}/`)
    resources = new ReplayResources(new ResourceStore(await createTestDatabase(), objects))
    const index = Buffer.from('<!doctype html><title>Replay</title>')
    const app = Buffer.from('console.log("replay")')
    const manifest = Buffer.from(JSON.stringify({
      entrypoint: 'index.html',
      files: {
        'index.html': createHash('sha256').update(index).digest('hex'),
        'app.js': createHash('sha256').update(app).digest('hex'),
      },
    }))
    buildId = createHash('sha256').update(manifest).digest('hex')
    await resources.storage.stage(`replay-viewers/${buildId}/index.html`, index, 'text/html')
    await resources.storage.stage(`replay-viewers/${buildId}/app.js`, app, 'text/javascript')
    await resources.publishViewer(buildId, manifest)
    vi.stubEnv('REPLAY_TRUST_PROXY', 'false')
    store = {
      manifest: vi.fn(() => ({
        ok: true,
        kind: 'replayManifest',
        apiVersion: 1,
        roomId: 'room-1',
        schemaVersion: 1,
        viewerBuildId: buildId,
        gameBuildId: 'game-1',
        firstStepNo: 0,
        lastStepNo: 1,
        missingPrefix: false,
        participants: [],
        segments: [{ checkpointStepNo: 0, firstStepNo: 0, lastStepNo: 1 }],
        steps: [],
        corruptRanges: [],
        customCards: [],
      })),
      segment: vi.fn(() => segmentResponse(buildId)),
      anchor: vi.fn(() => ({
        ok: false,
        code: 'anchor_mismatch',
        lifecycle: 'completed',
        message: 'Replay anchor does not match the archived frame',
      })),
    } as unknown as ReplayStore
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await resources.storage.objects.clearPrefix()
    resources.storage.objects.close()
    await resources.storage.db.close()
  })

  const routeOptions = (overrides: Partial<Parameters<typeof handleReplayRoute>[3]> = {}) => ({
    resources,
    packages: {} as ReplayPackageStore,
    limiter: new ReplayReadLimiter(),
    segmentLimiter: new ReplayReadLimiter(),
    gate: new ReplayBuildGate(),
    ...overrides,
  })

  const handle = async (
    req: IncomingMessage,
    limiter = new ReplayReadLimiter(),
  ): Promise<Awaited<CapturedResponse>> => {
    const { captured, res } = response()
    expect((await handleReplayRoute(req, res, store, routeOptions({ limiter })))).toBe(true)
    return captured
  }

  const handleStream = async (
    req: IncomingMessage,
    limiter = new ReplayReadLimiter(),
  ): Promise<CapturedResponse> => {
    const { captured, res, done } = streamingResponse()
    expect((await handleReplayRoute(req, res, store, routeOptions({ limiter })))).toBe(true)
    await done
    return captured
  }

  it('serves an ETag-revalidated public manifest without credential headers', async () => {
    const first = (await handle(request('/api/v1/replays/room-1/manifest')))
    expect(first.status).toBe(200)
    expect(first.headers).toMatchObject({
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache',
      'Content-Type': 'application/json; charset=utf-8',
    })
    expect(first.headers).not.toHaveProperty('Set-Cookie')

    const second = (await handle(request('/api/v1/replays/room-1/manifest', {
      'if-none-match': first.headers.ETag!,
    })))
    expect(second.status).toBe(304)
    expect(second.body).toHaveLength(0)
  })

  it('serves only hash-verified immutable viewer files', async () => {
    const first = await handleStream(request(`/replay-viewers/${buildId}/index.html`))
    expect(first.status).toBe(200)
    expect(first.headers['Cache-Control']).toBe('no-cache')
    const script = await handleStream(request(`/replay-viewers/${buildId}/app.js`))
    expect(script.headers['Cache-Control']).toBe('public, max-age=31536000, immutable')
    expect(first.headers['Content-Security-Policy']).toContain("form-action 'none'")
    expect(first.headers['Content-Security-Policy']).toContain(
      "img-src 'self' data: https://titanxxh.github.io/open-agricola-assets/",
    )
    expect(first.headers['Content-Security-Policy']).toContain(
      "font-src 'self' https://titanxxh.github.io/open-agricola-assets/",
    )
    expect(first.headers['Content-Security-Policy']).toContain(
      'https://raw.githubusercontent.com/titanxxh/open-agricola-assets/',
    )
    expect(first.headers['Content-Security-Policy']).toContain("script-src 'self';")
    expect(first.headers['Content-Security-Policy']).not.toContain(
      "script-src 'self' https:",
    )

    await resources.storage.objects.replace(`replay-viewers/${buildId}/app.js`, Buffer.from('tampered'), (await resources.storage.objects.get(`replay-viewers/${buildId}/app.js`))!.etag)
    expect((await handleStream(request(`/replay-viewers/${buildId}/index.html`))).status).toBe(200)
    expect((await handleStream(request(`/replay-viewers/${buildId}/app.js`))).status).toBe(503)

    await resources.storage.objects.replace(`replay-viewers/${buildId}/index.html`, Buffer.from('tampered'), (await resources.storage.objects.get(`replay-viewers/${buildId}/index.html`))!.etag)
    expect((await handleStream(request(`/replay-viewers/${buildId}/index.html`))).status).toBe(503)
    expect((await handleStream(request(`/replay-viewers/${buildId}/unknown.js`))).status).toBe(404)

    await resources.storage.objects.delete(`replay-viewers/${buildId}/index.html`)
    expect((await handleStream(request(`/replay-viewers/${buildId}/index.html`))).status).toBe(503)
  })

  it('allows the configured API origin for sandboxed viewer reads without trusting URL or proxy overrides', async () => {
    vi.stubEnv('PUBLIC_API_BASE', 'https://api.example:8443/backend/')
    const result = await handleStream(request(`/replay-viewers/${buildId}/index.html?api=https://untrusted.example`, {
      host: 'internal.example:5175',
      'x-forwarded-host': 'untrusted.example',
      'x-forwarded-proto': 'http',
      origin: 'https://untrusted.example',
    }))
    expect(result.headers['Content-Security-Policy'].split('; ').find(value => value.startsWith('connect-src ')))
      .toBe("connect-src 'self' https://api.example:8443")
    expect(result.headers).not.toHaveProperty('Access-Control-Allow-Credentials')
  })

  it('uses the request origin including scheme and port for local viewer reads without PUBLIC_API_BASE', async () => {
    vi.stubEnv('PUBLIC_API_BASE', '')
    const result = await handleStream(request(`/replay-viewers/${buildId}/index.html`, {
      host: 'localhost:5175',
      'x-forwarded-proto': 'https',
    }))
    expect(result.headers['Content-Security-Policy'].split('; ').find(value => value.startsWith('connect-src ')))
      .toBe("connect-src 'self' https://localhost:5175")
  })

  it('revalidates content-addressed replay images and rejects corruption', async () => {
    const image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1])
    const hash = createHash('sha256').update(image).digest('hex')
    await resources.storage.stage(`replay-assets/${hash}`, image, 'image/png')
    const first = await handleStream(request(`/replay-assets/${hash}`))
    expect(first.status).toBe(200)
    expect(first.headers['Content-Type']).toBe('image/png')
    expect(first.headers['Cache-Control']).toBe('public, max-age=0, must-revalidate')

    await resources.storage.objects.delete(`replay-assets/${hash}`)
    expect((await handleStream(request(`/replay-assets/${hash}`, {
      'if-none-match': first.headers.ETag!,
    }))).status).toBe(404)
    await resources.storage.objects.putImmutable(`replay-assets/${hash}`, Buffer.from('tampered'), 'image/png')
    expect((await handleStream(request(`/replay-assets/${hash}`))).status).toBe(503)
  })

  it('coalesces concurrent cold replay asset verification', async () => {
    const image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 2])
    const hash = createHash('sha256').update(image).digest('hex')
    await resources.storage.stage(`replay-assets/${hash}`, image, 'image/png')
    const reads = vi.spyOn(resources.storage.objects, 'get')

    const results = await Promise.all([
      handleStream(request(`/replay-assets/${hash}`)),
      handleStream(request(`/replay-assets/${hash}`)),
    ])

    expect(results.map(({ status }) => status)).toEqual([200, 200])
    expect(reads.mock.calls.filter(([key]) => key === `replay-assets/${hash}`)).toHaveLength(1)
    await resources.storage.ledger.append({ version: 1, entries: [], assetTakedowns: [{ hash, reason: 'moderation', removedAt: Date.now() }] })
    expect((await handleStream(request(`/replay-assets/${hash}`, { 'if-none-match': results[0]!.headers.ETag! }))).status).toBe(404)
  })

  it('applies an independent per-IP replay read limit', async () => {
    const limiter = new ReplayReadLimiter(1, () => 1_000)
    expect((await handle(request('/api/v1/replays/room-1/manifest'), limiter)).status).toBe(200)
    expect((await handle(request('/api/v1/replays/room-1/manifest'), limiter)).status).toBe(429)
  })

  it('rate-limits immutable viewer files before opening them', async () => {
    const limiter = new ReplayReadLimiter(1, () => 1_000)
    expect((await handleStream(
      request(`/replay-viewers/${buildId}/index.html`),
      limiter,
    )).status).toBe(200)
    expect((await handleStream(
      request(`/replay-viewers/${buildId}/index.html`),
      limiter,
    )).status).toBe(429)
  })

  it('uses the proxy-appended address and evicts expired rate-limit keys', async () => {
    vi.stubEnv('REPLAY_TRUST_PROXY', 'true')
    let now = 0
    const limiter = new ReplayReadLimiter(1, () => now)
    expect((await handle(request('/api/v1/replays/room-1/manifest', {
      'x-forwarded-for': 'spoofed-a, 203.0.113.5',
    }), limiter)).status).toBe(200)
    expect((await handle(request('/api/v1/replays/room-1/manifest', {
      'x-forwarded-for': 'spoofed-b, 203.0.113.5',
    }), limiter)).status).toBe(429)

    now = 60_001
    limiter.allow('fresh')
    const reads = (limiter as unknown as {
      reads: Map<string, { count: number; resetAt: number }>
    }).reads
    expect(reads.has('203.0.113.5')).toBe(false)
  })

  it('ignores forwarded addresses unless the proxy is trusted', async () => {
    const limiter = new ReplayReadLimiter(1, () => 1_000)
    expect((await handle(request('/api/v1/replays/room-1/manifest', {
      'x-forwarded-for': '203.0.113.1',
    }), limiter)).status).toBe(200)
    expect((await handle(request('/api/v1/replays/room-1/manifest', {
      'x-forwarded-for': '203.0.113.2',
    }), limiter)).status).toBe(429)
  })

  it('rejects malformed exact-anchor links before reading evidence', async () => {
    const result = (await handle(request('/api/v1/replays/room-1/anchors/1?frame=bad')))
    expect(result.status).toBe(400)
    expect(JSON.parse(result.body.toString())).toMatchObject({
      ok: false,
      code: 'invalid_context_link',
    })
    expect(store.anchor).not.toHaveBeenCalled()
  })

  it('revalidates segment ETags without changing the public body', async () => {
    const first = await handle(request('/api/v1/replays/room-1/segments/0'))
    expect(first.status).toBe(200)
    expect(JSON.parse(first.body.toString())).toEqual(segmentResponse(buildId))
    expect(first.headers['Access-Control-Expose-Headers']).toBe('ETag, Retry-After')
    expect(first.headers).not.toHaveProperty('Retry-After')
    const second = await handle(request('/api/v1/replays/room-1/segments/0', { 'if-none-match': first.headers.ETag! }))
    expect(second.status).toBe(304)
    expect(store.segment).toHaveBeenLastCalledWith('room-1', 0, expect.objectContaining({ maxStepBytes: 20 * 1024 * 1024 }))
  })

  it('serves a long archived segment through its exact UTF-8 byte limit and rejects the next byte', async () => {
    const segment = segmentResponse(buildId, 912)
    const frame = serializeState(createInitialState(42, { playerCount: 2 }), { actionHooks: undefined })
    const frameHash = 'a'.repeat(64)
    segment.steps = Array.from({ length: 16 }, (_, index) => ({
      stepNo: 912 + index, roomVersion: 912 + index, checkpointStepNo: 912, playerIndex: 0,
      commandType: 'action', intent: {}, frameHash, createdAt: index,
      frame: { ...frame, log: [{ key: '木'.repeat(350_000) }] },
    }))
    const limit = 20 * 1024 * 1024
    const padding = limit - Buffer.byteLength(JSON.stringify(segment))
    const last = segment.steps.at(-1)!
    last.frame.log[0]!.key += 'x'.repeat(padding)
    vi.mocked(store.segment).mockResolvedValue(segment)
    const url = '/api/v1/replays/room-1/segments/912'
    const accepted = await handle(request(url))
    expect(accepted.status).toBe(200)
    expect(accepted.body.byteLength).toBe(limit)
    expect(accepted.headers.ETag).toBe(`"${createHash('sha256').update(accepted.body).digest('hex')}"`)
    last.frame.log[0]!.key += 'x'
    const rejected = await handle(request(url))
    expect(rejected.status).toBe(503)
    expect(JSON.parse(rejected.body.toString())).toMatchObject({ code: 'replay_segment_unavailable' })
  })

  it('applies a lower per-IP quota to segments and anchors and says when to retry', async () => {
    const now = 10_000
    const options = routeOptions({ segmentLimiter: new ReplayReadLimiter(1, () => now) })
    const run = async (url: string) => {
      const { captured, res } = response()
      await handleReplayRoute(request(url), res, store, options)
      return captured
    }
    expect((await run('/api/v1/replays/room-1/segments/0')).status).toBe(200)
    const limited = await run(`/api/v1/replays/room-1/anchors/1?frame=${'a'.repeat(64)}`)
    expect(limited.status).toBe(429)
    expect(limited.headers['Retry-After']).toBe('60')
    expect(JSON.parse(limited.body.toString())).toMatchObject({ ok: false, code: 'rate_limited' })
    expect(store.anchor).not.toHaveBeenCalled()
    expect((await run('/api/v1/replays/room-1/manifest')).status).toBe(200)
  })

  it('runs a bounded number of builds, queues briefly in order and refuses the overflow', async () => {
    const pending = [deferred<unknown>(), deferred<unknown>()]
    const started: number[] = []
    store.segment = vi.fn((_roomId: string, checkpointStepNo: number) => {
      started.push(checkpointStepNo)
      return checkpointStepNo < 2 ? pending[checkpointStepNo]!.promise : segmentResponse(buildId, checkpointStepNo)
    }) as unknown as ReplayStore['segment']
    const options = routeOptions({ gate: new ReplayBuildGate({ active: 1, queued: 1, perClient: 5 }) })
    const run = (checkpointStepNo: number, ip: string) => {
      const { captured, res } = response()
      const req = { ...request(`/api/v1/replays/room-1/segments/${checkpointStepNo}`), socket: { remoteAddress: ip } } as IncomingMessage
      return handleReplayRoute(req, res, store, options).then(() => captured)
    }
    const first = run(0, '192.0.2.1')
    const second = run(1, '192.0.2.2')
    const refused = await run(2, '192.0.2.3')
    expect(refused.status).toBe(503)
    expect(refused.headers['Retry-After']).toBe('2')
    expect(JSON.parse(refused.body.toString())).toEqual({
      ok: false,
      code: 'replay_segment_unavailable',
      message: 'Replay reads are busy; retry shortly',
    })
    expect(started).toEqual([0])
    pending[0]!.resolve(segmentResponse(buildId, 0))
    expect((await first).status).toBe(200)
    await vi.waitFor(() => expect(started).toEqual([0, 1]))
    pending[1]!.resolve(segmentResponse(buildId, 1))
    expect((await second).status).toBe(200)
    expect((await run(3, '192.0.2.3')).status).toBe(200)
  })

  it('refuses a queued build that waited too long', async () => {
    vi.useFakeTimers()
    try {
      const pending = deferred<unknown>()
      store.segment = vi.fn(() => pending.promise) as unknown as ReplayStore['segment']
      const options = routeOptions({ gate: new ReplayBuildGate({ active: 1, queued: 1, perClient: 5, waitMs: 1_000 }) })
      const first = handleReplayRoute(request('/api/v1/replays/room-1/segments/0'), response().res, store, options)
      const { captured, res } = response()
      const queued = handleReplayRoute(request('/api/v1/replays/room-1/segments/1'), res, store, options)
      await vi.advanceTimersByTimeAsync(1_000)
      await queued
      expect(captured.status).toBe(503)
      expect(store.segment).toHaveBeenCalledTimes(1)
      pending.resolve(segmentResponse(buildId))
      await first
    } finally {
      vi.useRealTimers()
    }
  })

  it('limits concurrent builds from one client', async () => {
    const pending = deferred<unknown>()
    store.segment = vi.fn(() => pending.promise) as unknown as ReplayStore['segment']
    const options = routeOptions({ gate: new ReplayBuildGate({ active: 4, queued: 4, perClient: 1 }) })
    const first = handleReplayRoute(request('/api/v1/replays/room-1/segments/0'), response().res, store, options)
    const { captured, res } = response()
    await handleReplayRoute(request('/api/v1/replays/room-1/segments/1'), res, store, options)
    expect(captured.status).toBe(429)
    expect(captured.headers['Retry-After']).toBe('1')
    expect(store.segment).toHaveBeenCalledTimes(1)
    pending.resolve(segmentResponse(buildId))
    await first
    const { captured: after, res: afterRes } = response()
    await handleReplayRoute(request('/api/v1/replays/room-1/segments/1'), afterRes, store, options)
    expect(after.status).toBe(200)
  })

  it('stops running and queued builds when the client disconnects', async () => {
    const pending = deferred<unknown>()
    let runningSignal: AbortSignal | undefined
    store.segment = vi.fn((_roomId: string, _checkpointStepNo: number, options: { signal: AbortSignal }) => {
      runningSignal = options.signal
      return pending.promise
    }) as unknown as ReplayStore['segment']
    const options = routeOptions({ gate: new ReplayBuildGate({ active: 1, queued: 1, perClient: 5 }) })
    const running = response()
    const runningDone = handleReplayRoute(request('/api/v1/replays/room-1/segments/0'), running.res, store, options)
    const queued = response()
    const queuedDone = handleReplayRoute(request('/api/v1/replays/room-1/segments/1'), queued.res, store, options)

    queued.res.emit('close')
    await queuedDone
    expect(queued.captured.status).toBe(0)

    running.res.emit('close')
    expect(runningSignal?.aborted).toBe(true)
    pending.resolve(segmentResponse(buildId))
    await runningDone
    expect(running.captured.status).toBe(0)
    expect(store.segment).toHaveBeenCalledTimes(1)

    const next = response()
    await handleReplayRoute(request('/api/v1/replays/room-1/segments/2'), next.res, store, options)
    expect(next.captured.status).toBe(200)
  })
})
