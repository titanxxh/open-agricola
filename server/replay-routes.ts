import { prereleaseArchiveReadState, PRERELEASE_ARCHIVE_RETENTION_MS } from './game/prerelease-archive-retention'
import { isPrerelease } from './prerelease-access'
import { supportsReplayBridge } from '../shared/contract/replay-viewer-build'
import { replayBridgeImageType, REPLAY_BRIDGE_MAX_BYTES, REPLAY_SEGMENT_MAX_BYTES } from '../shared/contract/protocol/replay-bridge'
import { clientIp } from './client-ip'
import { createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname } from 'node:path'
import type { GameContextErrorCode } from '../shared/contract/protocol/game-context.ts'
import type { ReplayPackageManifestResponse } from '../shared/replay-package/format.ts'
import type {
  ReplayAnchorResponse,
  ReplayManifestResponse,
  ReplaySegmentResponse,
} from '../shared/contract/protocol/replay.ts'
import { ReplayResources, validViewerPath } from './storage/replay-resources'
import { ResourceIntegrityError } from './storage/resource-store'
import { objectHash } from './storage/s3-store'
import { ReplayReadAbortedError, replayResponseTooLarge, ReplayStore } from './game/replay-store.ts'
import type { ReplayPackageStore } from './game/replay-package/package-store.ts'
import { REPLAY_RETENTION_MS } from './game/replay-retention.ts'
import { getRequestOrigin } from './http-origin'

const MANIFEST_ROUTE = /^\/api\/v1\/replays\/([^/]+)\/manifest$/
const SEGMENT_ROUTE = /^\/api\/v1\/replays\/([^/]+)\/segments\/(\d+)$/
const ANCHOR_ROUTE = /^\/api\/v1\/replays\/([^/]+)\/anchors\/(\d+)$/
const PACKAGE_MANIFEST_ROUTE = /^\/api\/v1\/replays\/([^/]+)\/package\/manifest$/
const PACKAGE_SEGMENT_ROUTE = /^\/api\/v1\/replays\/([^/]+)\/package\/segments\/(\d+)\/([a-f0-9]{64})$/
const VIEWER_ROUTE = /^\/replay-viewers\/([a-f0-9]{64})\/(.+)$/
const PRIVATE_ASSET_ROUTE = /^\/api\/v1\/replays\/([^/]+)\/assets\/([a-f0-9]{64})$/
const ASSET_ROUTE = /^\/replay-assets\/([a-f0-9]{64})$/
const CONTEXT_ID = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/
const MAX_RESPONSE_BYTES = REPLAY_BRIDGE_MAX_BYTES
const READ_LIMIT_PER_MINUTE = 240
/** Segments and Anchors expand whole checkpoint chains; a debounced viewer needs far fewer. */
export const SEGMENT_READ_LIMIT_PER_MINUTE = 30
const BUSY_RETRY_AFTER_SECONDS = 2
const PREPARING_RETRY_AFTER_SECONDS = 10
const MAX_SEGMENT_NO = 2 ** 31 - 1
/**
 * Only the browser may keep a segment: a shared cache would serve it after removal.
 * `no-transform` keeps proxies from re-encoding the stored bytes.
 */
const PACKAGE_SEGMENT_CACHE = `private, max-age=${REPLAY_RETENTION_MS / 1000}, immutable, no-transform`
type ReplayResponse = ReplayManifestResponse | ReplaySegmentResponse | ReplayAnchorResponse | ReplayPackageManifestResponse

const statusForCode = (code: GameContextErrorCode): number => {
  switch (code) {
    case 'invalid_context_link':
      return 400
    case 'login_required':
      return 401
    case 'not_participant':
      return 403
    case 'unknown_context':
    case 'replay_unavailable':
      return 404
    case 'anchor_mismatch':
    case 'context_changed':
      return 409
    case 'context_expired':
    case 'context_removed':
      return 410
    case 'rate_limited':
      return 429
    case 'replay_segment_unavailable':
    case 'replay_preparing':
    case 'viewer_unavailable':
      return 503
  }
}

const publicHeaders = (contentType: string, cacheControl: string): Record<string, string> => ({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Expose-Headers': 'ETag, Retry-After',
  'Cache-Control': cacheControl,
  'Content-Type': contentType,
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'X-Content-Type-Options': 'nosniff',
})

const privateHeaders = (contentType: string): Record<string, string> => ({ 'Cache-Control': 'no-store',
  'Content-Type': contentType, 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff' })

const sendJson = (
  req: IncomingMessage,
  res: ServerResponse,
  response: ReplayResponse,
  retryAfterSeconds?: number,
  cacheControl: 'no-cache' | 'no-store' = 'no-cache',
): void => {
  let status = response.ok ? 200 : statusForCode(response.code)
  let body = JSON.stringify(response)
  const limit = response.ok && response.kind === 'replaySegment' ? REPLAY_SEGMENT_MAX_BYTES : MAX_RESPONSE_BYTES
  if (Buffer.byteLength(body) > limit) {
    status = 503
    body = JSON.stringify(replayResponseTooLarge())
  }
  const headers = isPrerelease() ? privateHeaders('application/json; charset=utf-8') : publicHeaders('application/json; charset=utf-8', cacheControl)
  if (retryAfterSeconds !== undefined) headers['Retry-After'] = String(retryAfterSeconds)
  if (status === 200 && cacheControl !== 'no-store' && !isPrerelease()) {
    const etag = `"${createHash('sha256').update(body).digest('hex')}"`
    headers.ETag = etag
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers)
      res.end()
      return
    }
  }
  res.writeHead(status, headers)
  res.end(body)
}

const sendInvalidLink = (req: IncomingMessage, res: ServerResponse): void =>
  sendJson(req, res, {
    ok: false,
    code: 'invalid_context_link',
    message: 'Invalid replay link',
  })

const decodeRoomId = (raw: string): string | null => {
  try {
    const roomId = decodeURIComponent(raw)
    return roomId.length <= 128 && CONTEXT_ID.test(roomId) ? roomId : null
  } catch {
    return null
  }
}

const parseStepNo = (raw: string): number | null => {
  const value = Number(raw)
  return Number.isSafeInteger(value) && value >= 0 ? value : null
}

export class ReplayReadLimiter {
  private readonly reads = new Map<string, { count: number; resetAt: number }>()
  private readonly max: number
  private readonly now: () => number
  private nextCleanupAt = 0

  constructor(
    max = READ_LIMIT_PER_MINUTE,
    now: () => number = Date.now,
  ) {
    this.max = max
    this.now = now
  }

  allow(ip: string): boolean {
    return this.check(ip) === null
  }

  /** Counts one read; returns null when allowed, otherwise seconds until the window resets. */
  check(ip: string): number | null {
    if (process.env.DISABLE_RATE_LIMIT === '1') return null
    const now = this.now()
    if (now >= this.nextCleanupAt) {
      for (const [key, entry] of this.reads) {
        if (entry.resetAt <= now) this.reads.delete(key)
      }
      this.nextCleanupAt = now + 60_000
    }
    const current = this.reads.get(ip)
    if (!current || current.resetAt <= now) {
      this.reads.set(ip, { count: 1, resetAt: now + 60_000 })
      return null
    }
    current.count += 1
    return current.count <= this.max ? null : Math.max(1, Math.ceil((current.resetAt - now) / 1000))
  }
}

type GateRefusal = 'busy' | 'client_busy' | 'aborted'
type GateWaiter = { grant: () => void }

/**
 * Per-instance admission for expensive Replay reads (manifest, Segment,
 * Anchor). Building them is CPU-bound on the shared event loop, so a few run
 * at a time; a short FIFO queue absorbs bursts and anything beyond it is
 * refused immediately instead of piling onto the database pool (#2110).
 */
export class ReplayBuildGate {
  private active = 0
  private readonly queue: GateWaiter[] = []
  private readonly perClient = new Map<string, number>()
  private readonly limits: { active: number; queued: number; perClient: number; waitMs: number }

  constructor(limits: Partial<ReplayBuildGate['limits']> = {}) {
    this.limits = { active: 2, queued: 8, perClient: 2, waitMs: 5_000, ...limits }
  }

  async acquire(client: string, signal: AbortSignal): Promise<{ release: () => void } | GateRefusal> {
    if (signal.aborted) return 'aborted'
    if ((this.perClient.get(client) ?? 0) >= this.limits.perClient) return 'client_busy'
    if (this.active >= this.limits.active || this.queue.length > 0) {
      if (this.queue.length >= this.limits.queued) return 'busy'
      this.hold(client)
      const outcome = await new Promise<'granted' | 'busy' | 'aborted'>((resolve) => {
        const settle = (value: 'granted' | 'busy' | 'aborted') => {
          clearTimeout(timer)
          signal.removeEventListener('abort', onAbort)
          const index = this.queue.indexOf(waiter)
          if (index >= 0) this.queue.splice(index, 1)
          resolve(value)
        }
        const waiter: GateWaiter = { grant: () => settle('granted') }
        const onAbort = () => settle('aborted')
        const timer = setTimeout(() => settle('busy'), this.limits.waitMs)
        signal.addEventListener('abort', onAbort, { once: true })
        this.queue.push(waiter)
      })
      if (outcome !== 'granted') {
        this.drop(client)
        return outcome
      }
    } else {
      this.active += 1
      this.hold(client)
    }
    let released = false
    return {
      release: () => {
        if (released) return
        released = true
        this.drop(client)
        const next = this.queue[0]
        // The slot passes straight to the next waiter, so `active` is unchanged.
        if (next) next.grant()
        else this.active -= 1
      },
    }
  }

  private hold(client: string): void {
    this.perClient.set(client, (this.perClient.get(client) ?? 0) + 1)
  }

  private drop(client: string): void {
    const count = (this.perClient.get(client) ?? 0) - 1
    if (count > 0) this.perClient.set(client, count)
    else this.perClient.delete(client)
  }
}

/** Aborts when the client disconnects before the response finished. */
const abortWhenClosed = (res: ServerResponse): AbortSignal => {
  const controller = new AbortController()
  const abortBeforeFinish = () => {
    if (!res.writableFinished) controller.abort()
  }
  if (res.destroyed) abortBeforeFinish()
  else res.once('close', abortBeforeFinish)
  return controller.signal
}

const mimeType = (path: string): string => {
  switch (extname(path).toLowerCase()) {
    case '.html':
      return 'text/html; charset=utf-8'
    case '.js':
      return 'text/javascript; charset=utf-8'
    case '.css':
      return 'text/css; charset=utf-8'
    case '.json':
      return 'application/json; charset=utf-8'
    case '.svg':
      return 'image/svg+xml'
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.woff2':
      return 'font/woff2'
    default:
      return 'application/octet-stream'
  }
}

const viewerUnavailable = (res: ServerResponse, status: number): void => {
  res.writeHead(status, publicHeaders('application/json; charset=utf-8', 'no-cache'))
  res.end(JSON.stringify({ ok: false, code: 'viewer_unavailable', message: 'Replay viewer not found' }))
}

const serveViewerFile = async (req: IncomingMessage, res: ServerResponse, resources: ReplayResources, buildId: string, rawPath: string): Promise<void> => {
  let path: string
  try { path = decodeURIComponent(rawPath) } catch { viewerUnavailable(res, 404); return }
  if (!validViewerPath(path)) { viewerUnavailable(res, 404); return }
  const build = await resources.viewer(buildId)
  if (!build) { viewerUnavailable(res, 503); return }
  if (path !== 'manifest.json' && !Object.hasOwn(build.files, path)) { viewerUnavailable(res, 404); return }
  const object = await resources.storage.read(`replay-viewers/${buildId}/${path}`)
  const hash = path === 'manifest.json' ? buildId : build.files[path]!
  if (!object || objectHash(object.body) !== hash) { viewerUnavailable(res, 503); return }
  const headers = publicHeaders(mimeType(path), path === 'index.html' ? 'no-cache' : 'public, max-age=31536000, immutable')
  headers.ETag = `"${hash}"`
  if (path === 'index.html') {
    const apiOrigin = new URL(process.env.PUBLIC_API_BASE || getRequestOrigin(req)).origin
    headers['Content-Security-Policy'] = [
      "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
      `img-src 'self' data: https://titanxxh.github.io/open-agricola-assets/ https://raw.githubusercontent.com/titanxxh/open-agricola-assets/${isPrerelease() && supportsReplayBridge(build, 1) ? " blob:" : ""}`,
      "font-src 'self' https://titanxxh.github.io/open-agricola-assets/ https://raw.githubusercontent.com/titanxxh/open-agricola-assets/",
      `connect-src 'self' ${apiOrigin}`, "frame-ancestors *", "base-uri 'none'", "form-action 'none'",
    ].join('; ')
  }
  res.writeHead(200, headers)
  res.end(object.body)
}

const serveReplayAsset = async (req: IncomingMessage, res: ServerResponse, resources: ReplayResources, hash: string): Promise<void> => {
  const object = await resources.storage.read(`replay-assets/${hash}`)
  if (!object) {
    res.writeHead(404, publicHeaders('application/json; charset=utf-8', 'no-cache'))
    res.end(JSON.stringify({ ok: false, code: 'replay_segment_unavailable', message: 'Replay asset not found' }))
    return
  }
  if (objectHash(object.body) !== hash) throw new Error('Replay asset integrity failure')
  const headers = { ...publicHeaders(object.contentType, 'public, max-age=0, must-revalidate'), ETag: `"${hash}"` }
  // The shared barrier is checked even for conditional browser requests.
  if (req.headers['if-none-match'] === headers.ETag) { res.writeHead(304, headers); res.end(); return }
  res.writeHead(200, headers)
  res.end(object.body)
}

/** Sends one segment exactly as stored; a private one is never cached. */
const sendPackageSegment = (
  req: IncomingMessage,
  res: ServerResponse,
  payload: Buffer,
  contentHash: string,
): void => {
  const headers: Record<string, string> = isPrerelease()
    ? privateHeaders('application/json; charset=utf-8')
    : { ...publicHeaders('application/json; charset=utf-8', PACKAGE_SEGMENT_CACHE), ETag: `"${contentHash}"` }
  if (headers.ETag && req.headers['if-none-match'] === headers.ETag) {
    res.writeHead(304, headers)
    res.end()
    return
  }
  headers['Content-Encoding'] = 'gzip'
  headers['Content-Length'] = String(payload.length)
  res.writeHead(200, headers)
  res.end(payload)
}

const handlePackageRoute = async (
  req: IncomingMessage,
  res: ServerResponse,
  packages: ReplayPackageStore,
  store: ReplayStore,
  resources: ReplayResources,
  route: { roomId: string; segment: { segmentNo: number; contentHash: string } | null },
  signal: AbortSignal,
): Promise<void> => {
  // A private segment passes every check of its manifest first, and the archive is checked again before bytes leave.
  const refused = isPrerelease() ? await store.archiveUnavailable(route.roomId) : null
  if (refused) { sendJson(req, res, refused); return }
  let response: ReplayPackageManifestResponse | null = null
  if (!route.segment || isPrerelease()) {
    response = await packages.manifest(route.roomId)
    if (signal.aborted) return
    if (response.ok) {
      const viewer = await resources.viewer(response.viewerBuildId)
      if (!viewer || isPrerelease() && !supportsReplayBridge(viewer, response.schemaVersion, response.packageVersion)) {
        response = { ok: false, code: 'viewer_unavailable', message: 'Replay viewer is unavailable' }
      }
    }
  }
  let payload: Buffer | null = null
  if (route.segment && (response === null || response.ok)) {
    const stored = await packages.segment(route.roomId, route.segment.segmentNo, route.segment.contentHash)
    if (Buffer.isBuffer(stored)) payload = stored
    else response = stored
  }
  const unavailable = isPrerelease() && (payload || response?.ok) ? await store.archiveUnavailable(route.roomId) : null
  if (signal.aborted) return
  if (unavailable) { sendJson(req, res, unavailable); return }
  if (payload) { sendPackageSegment(req, res, payload, route.segment!.contentHash); return }
  const retryAfter = !response!.ok && response!.code === 'replay_preparing' ? PREPARING_RETRY_AFTER_SECONDS : undefined
  sendJson(req, res, response!, retryAfter, 'no-store')
}

export async function handleReplayRoute(
  req: IncomingMessage,
  res: ServerResponse,
  store: ReplayStore,
  options: {
    resources: ReplayResources
    packages: ReplayPackageStore
    limiter: ReplayReadLimiter
    /** Additional per-IP quota for Segments, package segments and Anchors. */
    segmentLimiter: ReplayReadLimiter
    gate: ReplayBuildGate
  },
): Promise<Awaited<boolean>> {
  if (req.method !== 'GET' || !req.url) return false
  const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`)
  const viewerMatch = VIEWER_ROUTE.exec(url.pathname)
  const assetMatch = ASSET_ROUTE.exec(url.pathname)
  const privateAssetMatch = isPrerelease() ? PRIVATE_ASSET_ROUTE.exec(url.pathname) : null
  const manifestMatch = MANIFEST_ROUTE.exec(url.pathname)
  const segmentMatch = SEGMENT_ROUTE.exec(url.pathname)
  const anchorMatch = ANCHOR_ROUTE.exec(url.pathname)
  const packageManifestMatch = PACKAGE_MANIFEST_ROUTE.exec(url.pathname)
  const packageSegmentMatch = PACKAGE_SEGMENT_ROUTE.exec(url.pathname)
  const packageMatch = packageManifestMatch ?? packageSegmentMatch
  if (
    !viewerMatch
    && !assetMatch
    && !manifestMatch
    && !segmentMatch
    && !anchorMatch
    && !packageMatch
    && !privateAssetMatch
  ) return false
  const cacheControl = packageMatch ? 'no-store' : 'no-cache'
  const ip = clientIp(req)
  const retryAfter = options.limiter.check(ip)
    ?? (segmentMatch || anchorMatch || packageSegmentMatch ? options.segmentLimiter.check(ip) : null)
  if (retryAfter !== null) {
    sendJson(req, res, {
      ok: false,
      code: 'rate_limited',
      message: 'Too many replay requests',
    }, retryAfter, cacheControl)
    return true
  }
  if (viewerMatch) {
    try { await serveViewerFile(
      req,
      res,
      options.resources,
      viewerMatch[1]!,
      viewerMatch[2]!,
    ) } catch (error) {
      if (!(error instanceof ResourceIntegrityError)) throw error
      viewerUnavailable(res, 503)
    }
    return true
  }
  if (assetMatch) {
    try { await serveReplayAsset(req, res, options.resources, assetMatch[1]!) } catch (error) {
      if (!(error instanceof ResourceIntegrityError)) throw error
      sendJson(req, res, { ok: false, code: 'replay_segment_unavailable', message: 'Replay asset failed its integrity check' })
    }
    return true
  }
  const match = manifestMatch ?? segmentMatch ?? anchorMatch ?? packageMatch ?? privateAssetMatch
  const roomId = decodeRoomId(match![1]!)
  const checkpointStepNo = segmentMatch ? parseStepNo(segmentMatch[2]!) : null
  const packageSegmentNo = packageSegmentMatch ? parseStepNo(packageSegmentMatch[2]!) : null
  const stepNo = anchorMatch ? parseStepNo(anchorMatch[2]!) : null
  const frameHash = url.searchParams.get('frame') ?? ''
  if (
    !roomId
    || (segmentMatch && checkpointStepNo === null)
    || (packageSegmentMatch && (packageSegmentNo === null || packageSegmentNo > MAX_SEGMENT_NO))
    || (anchorMatch && (stepNo === null || !/^[a-f0-9]{64}$/.test(frameHash)))
  ) {
    sendInvalidLink(req, res)
    return true
  }
  const signal = abortWhenClosed(res)
  const admission = await options.gate.acquire(ip, signal)
  if (admission === 'aborted') return true
  if (admission === 'client_busy') {
    sendJson(req, res, { ok: false, code: 'rate_limited', message: 'Too many replay requests' }, 1, cacheControl)
    return true
  }
  if (admission === 'busy') {
    sendJson(req, res, {
      ok: false,
      code: 'replay_segment_unavailable',
      message: 'Replay reads are busy; retry shortly',
    }, BUSY_RETRY_AFTER_SECONDS, cacheControl)
    return true
  }
  try {
    if (packageMatch) {
      await handlePackageRoute(req, res, options.packages, store, options.resources, {
        roomId,
        segment: packageSegmentMatch
          ? { segmentNo: packageSegmentNo!, contentHash: packageSegmentMatch[3]! }
          : null,
      }, signal)
      return true
    }
    const manifest = manifestMatch || isPrerelease() ? await store.manifest(roomId, { signal }) : null
    if (signal.aborted) return true
    if (manifest?.ok) {
      const viewer = await options.resources.viewer(manifest.viewerBuildId)
      if (signal.aborted) return true
      if (!viewer || isPrerelease() && !supportsReplayBridge(viewer, manifest.schemaVersion)) {
        sendJson(req, res, { ok: false, code: 'viewer_unavailable', lifecycle: 'completed', message: 'Replay viewer is unavailable' })
        return true
      }
    }
    let response: ReplayResponse
    if (manifest && (manifestMatch || !manifest.ok)) {
      response = manifest
    } else if (privateAssetMatch && manifest?.ok) {
      const hash = privateAssetMatch[2]!
      try {
        const object = await options.resources.asset(roomId, hash, manifest.customCards)
        if (!object || !replayBridgeImageType(object.contentType) || object.body.byteLength > MAX_RESPONSE_BYTES) {
          sendJson(req, res, { ok: false, code: 'not_participant', message: 'Replay asset is unavailable in this context' })
        } else {
          const unavailable = await store.archiveUnavailable(roomId)
          if (unavailable) sendJson(req, res, unavailable)
          else {
            const state = await prereleaseArchiveReadState(options.resources.storage.db,roomId)
            const available = await options.resources.assetAvailable(roomId,hash,manifest.customCards)
            if (!available || !state || state.lifecycle !== 'completed' && state.lifecycle !== 'terminated') {
              sendJson(req,res,{ok:false,code:'not_participant',message:'Replay asset is unavailable in this context'})
            } else if (state.expired || state.endedAt !== null && Date.now() >= state.endedAt + PRERELEASE_ARCHIVE_RETENTION_MS) {
              sendJson(req,res,{ok:false,code:'context_expired',message:'Replay archive expired'})
            } else { res.writeHead(200, privateHeaders(object.contentType)); res.end(object.body) }
          }
        }
      } catch (error) {
        if (!(error instanceof ResourceIntegrityError)) throw error
        sendJson(req, res, { ok: false, code: 'replay_segment_unavailable', message: 'Replay asset failed its integrity check' })
      }
      return true
    } else if (segmentMatch) {
      response = await store.segment(roomId, checkpointStepNo!, { signal, withoutPackage: true, maxStepBytes: REPLAY_SEGMENT_MAX_BYTES })
    } else {
      response = await store.anchor(roomId, stepNo!, frameHash, { signal, withoutPackage: true })
    }
    if (signal.aborted) return true
    const unavailable = isPrerelease() && response.ok ? await store.archiveUnavailable(roomId) : null
    if (!signal.aborted) sendJson(req, res, unavailable ?? response)
  } catch (error) {
    if (!(error instanceof ReplayReadAbortedError)) throw error
  } finally {
    admission.release()
  }
  return true
}
