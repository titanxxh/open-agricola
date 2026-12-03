import type { ReplayUnavailableError } from '../../shared/contract/protocol/replay'
import type {
  ReplayPackageManifestResponse,
  ReplayPackageSegmentDescriptor,
} from '../../shared/replay-package/format'

/** The two things playback reads. The private bridge carries the same requests. */
export type ReplayPackageRead =
  | { kind: 'packageManifest' }
  | { kind: 'packageSegment'; segmentNo: number; contentHash: string }
export type ReplayPackageReader = (read: ReplayPackageRead, signal: AbortSignal) => Promise<Response>

const DEFAULT_RETRY_SECONDS = 5
const MAX_RETRY_SECONDS = 60

const wait = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })

const readError = async (response: Response): Promise<ReplayUnavailableError> => {
  try {
    return await response.json() as ReplayUnavailableError
  } catch {
    return { ok: false, code: 'viewer_unavailable', message: `HTTP ${response.status}` }
  }
}

/** Reads once the server can answer: a rate limit, a busy server and an unfinished package say when to ask again. */
const read = async (
  send: ReplayPackageReader,
  target: ReplayPackageRead,
  signal: AbortSignal,
  { onPreparing, waitForServer = true }: { onPreparing?: () => void; waitForServer?: boolean } = {},
): Promise<Response | { status: number; error: ReplayUnavailableError }> => {
  for (;;) {
    const response = await send(target, signal)
    if (response.ok) return response
    const retryAfter = response.headers.get('Retry-After')
    const error = await readError(response)
    if (!waitForServer) return { status: response.status, error }
    const preparing = error.code === 'replay_preparing'
    if (!preparing && response.status !== 429 && !(response.status === 503 && retryAfter !== null)) {
      return { status: response.status, error }
    }
    if (preparing) onPreparing?.()
    const seconds = Number(retryAfter)
    await wait(Math.min(MAX_RETRY_SECONDS, seconds > 0 ? seconds : DEFAULT_RETRY_SECONDS) * 1000, signal)
  }
}

export const httpReplayPackageReader = (
  apiBase: string,
  roomId: string,
  fetchData: (url: string, init: RequestInit) => Promise<Response> = fetch,
): ReplayPackageReader => (target, signal) => {
  const root = `${apiBase}/api/v1/replays/${encodeURIComponent(roomId)}/package`
  const path = target.kind === 'packageManifest' ? 'manifest' : `segments/${target.segmentNo}/${target.contentHash}`
  return fetchData(`${root}/${path}`, { credentials: 'omit', signal })
}

const segmentRead = ({ segmentNo, contentHash }: ReplayPackageSegmentDescriptor): ReplayPackageRead =>
  ({ kind: 'packageSegment', segmentNo, contentHash })

export const fetchReplayPackageManifest = async (
  reader: ReplayPackageReader,
  signal: AbortSignal,
  onPreparing: () => void,
): Promise<ReplayPackageManifestResponse> => {
  const result = await read(reader, { kind: 'packageManifest' }, signal, { onPreparing })
  return 'error' in result ? result.error : await result.json() as ReplayPackageManifestResponse
}

/** The segment JSON; `missing` when this package has no such segment. */
export const fetchReplayPackageSegment = async (
  reader: ReplayPackageReader,
  segment: ReplayPackageSegmentDescriptor,
  signal: AbortSignal,
): Promise<{ json: string } | { error: ReplayUnavailableError; missing: boolean }> => {
  const result = await read(reader, segmentRead(segment), signal)
  return 'error' in result
    ? { error: result.error, missing: result.status === 503 && result.error.code === 'replay_segment_unavailable' }
    : { json: await result.text() }
}

/** One attempt to read a segment before it is needed; null when the server cannot answer now. */
export const prefetchReplayPackageSegment = async (
  reader: ReplayPackageReader,
  segment: ReplayPackageSegmentDescriptor,
  signal: AbortSignal,
): Promise<string | null> => {
  const result = await read(reader, segmentRead(segment), signal, { waitForServer: false })
  return 'error' in result ? null : await result.text()
}
