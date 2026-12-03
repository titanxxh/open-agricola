import type { ReplayUnavailableError } from '../../shared/contract/protocol/replay'
import type {
  ReplayPackageManifestResponse,
  ReplayPackageSegmentDescriptor,
} from '../../shared/replay-package/format'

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
  url: string,
  signal: AbortSignal,
  { onPreparing, waitForServer = true }: { onPreparing?: () => void; waitForServer?: boolean } = {},
): Promise<Response | { status: number; error: ReplayUnavailableError }> => {
  for (;;) {
    const response = await fetch(url, { credentials: 'omit', signal })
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

const packageUrl = (apiBase: string, roomId: string): string =>
  `${apiBase}/api/v1/replays/${encodeURIComponent(roomId)}/package`

const segmentUrl = (apiBase: string, roomId: string, segment: ReplayPackageSegmentDescriptor): string =>
  `${packageUrl(apiBase, roomId)}/segments/${segment.segmentNo}/${segment.contentHash}`

export const fetchReplayPackageManifest = async (
  apiBase: string,
  roomId: string,
  signal: AbortSignal,
  onPreparing: () => void,
): Promise<ReplayPackageManifestResponse> => {
  const result = await read(`${packageUrl(apiBase, roomId)}/manifest`, signal, { onPreparing })
  return 'error' in result ? result.error : await result.json() as ReplayPackageManifestResponse
}

/** The segment JSON; `missing` when this package has no such segment. */
export const fetchReplayPackageSegment = async (
  apiBase: string,
  roomId: string,
  segment: ReplayPackageSegmentDescriptor,
  signal: AbortSignal,
): Promise<{ json: string } | { error: ReplayUnavailableError; missing: boolean }> => {
  const result = await read(segmentUrl(apiBase, roomId, segment), signal)
  return 'error' in result
    ? { error: result.error, missing: result.status === 503 && result.error.code === 'replay_segment_unavailable' }
    : { json: await result.text() }
}

/** One attempt to read a segment before it is needed; null when the server cannot answer now. */
export const prefetchReplayPackageSegment = async (
  apiBase: string,
  roomId: string,
  segment: ReplayPackageSegmentDescriptor,
  signal: AbortSignal,
): Promise<string | null> => {
  const result = await read(segmentUrl(apiBase, roomId, segment), signal, { waitForServer: false })
  return 'error' in result ? null : await result.text()
}
