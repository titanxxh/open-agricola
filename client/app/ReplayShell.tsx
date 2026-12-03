import { browserApiFetch } from '../services/browser-api'
import { assertPrereleaseAccess, getPrereleaseRuntime, isPrereleaseClient, subscribePrereleaseAccess } from '../services/prerelease-runtime'
import { attachReplayBridge, type ReplayBridgeSource } from './replay-bridge'
import type { ReplayBridgeContext } from '../../shared/contract/protocol/replay-bridge'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CompletedGameContextDescriptor, TerminatedGameContextDescriptor } from '../../shared/contract/protocol/game-context'
import type {
  ReplayAnchorResponse,
  ReplayManifest,
  ReplayManifestResponse,
} from '../../shared/contract/protocol/replay'
import type { ReplayPackageManifest } from '../../shared/replay-package/format'
import { nearestViewableStep, viewableReplaySteps } from '../../shared/replay-package/navigation'
import { BrandMark } from '../components/common/BrandMark'
import { LocaleSwitcher } from '../components/common/LocaleSwitcher'
import { SiteCommunityLinks } from '../components/common/SiteCommunityLinks'
import { API_BASE } from '../config'
import { useLocale } from '../contexts/LocaleContext'
import { fetchReplayPackageManifest, httpReplayPackageReader } from '../services/replay-package'
import { getPlayerDisplayName } from '../utils/player-name'
import { BugReportBar } from './BugReportBar'
import { verifyReplayViewerBuild } from './replay-viewer-build'
import '../styles/pages/replay.css'

type Perspective = 'open' | `p${number}`
type Layout = 'timeline' | 'board'
type ReplayLocation = {
  perspective: Perspective
  layout: Layout | null
  step: number | null
}

/** Games without a locked package version keep the v1 Replay. */
type ShellManifest = ReplayManifest | ReplayPackageManifest
type Problem = 'viewerUnavailable' | 'replayUnavailable' | 'replayLinkMismatch'

class ReplayProblem extends Error {
  readonly problem: Problem

  constructor(problem: Problem) {
    super(problem)
    this.problem = problem
  }
}

/** The step to show for this target; a package skips what it cannot show. */
const shownStep = (manifest: ShellManifest, stepNo: number): number | null =>
  manifest.kind === 'replayPackageManifest'
    ? nearestViewableStep(viewableReplaySteps(manifest), stepNo)
    : stepNo

/** The link's position, or null when it names none. */
const linkedAnchor = (): { stepNo: number; frameHash: string } | null => {
  const params = new URLSearchParams(window.location.search)
  const rawStep = params.get('step')
  const frameHash = params.get('frame')
  if (rawStep === null && frameHash === null) return null
  if (!/^(0|[1-9]\d*)$/.test(rawStep ?? '') || !/^[a-f0-9]{64}$/.test(frameHash ?? '')) {
    throw new ReplayProblem('replayLinkMismatch')
  }
  return { stepNo: Number(rawStep), frameHash: frameHash! }
}

const loadPackageManifest = async (
  roomId: string,
  signal: AbortSignal,
  onPreparing: () => void,
): Promise<ReplayPackageManifest> => {
  const reader = httpReplayPackageReader(API_BASE, roomId, isPrereleaseClient() ? browserApiFetch : fetch)
  const manifest = await fetchReplayPackageManifest(reader, signal, onPreparing)
  if (!manifest.ok) {
    throw new ReplayProblem(manifest.code === 'viewer_unavailable' ? 'viewerUnavailable' : 'replayUnavailable')
  }
  const anchor = linkedAnchor()
  if (anchor && manifest.steps.find((step) => step.stepNo === anchor.stepNo)?.frameHash !== anchor.frameHash) {
    throw new ReplayProblem('replayLinkMismatch')
  }
  if (shownStep(manifest, manifest.firstStepNo) === null) throw new ReplayProblem('replayUnavailable')
  return manifest
}

const loadV1Manifest = async (
  roomId: string,
  replay: NonNullable<CompletedGameContextDescriptor['replay']>,
  signal: AbortSignal,
): Promise<ReplayManifest> => {
  const read = isPrereleaseClient() ? browserApiFetch : fetch
  const response = await read(
    `${API_BASE}/api/v1/replays/${encodeURIComponent(roomId)}/manifest`,
    { credentials: 'omit', signal },
  )
  const manifest = await response.json() as ReplayManifestResponse
  if (!manifest.ok) throw new Error('replay_manifest_unavailable')
  const link = linkedAnchor()
  if (!link) return manifest
  const anchorResponse = await read(
    `${API_BASE}/api/v1/replays/${encodeURIComponent(roomId)}/anchors/${link.stepNo}?frame=${link.frameHash}`,
    { credentials: 'omit', signal },
  )
  const anchor = await anchorResponse.json() as ReplayAnchorResponse
  if (!anchor.ok) {
    if (anchor.code === 'anchor_mismatch') throw new ReplayProblem('replayLinkMismatch')
    if (
      anchor.code !== 'replay_segment_unavailable'
      || anchor.verifiedAnchor?.stepNo !== link.stepNo
      || anchor.verifiedAnchor.frameHash !== link.frameHash
    ) throw new Error('replay_anchor_unavailable')
  } else if (
    anchor.roomId !== roomId
    || anchor.schemaVersion !== replay.schemaVersion
    || anchor.viewerBuildId !== replay.viewerBuildId
    || anchor.anchor.stepNo !== link.stepNo
    || anchor.anchor.frameHash !== link.frameHash
  ) throw new ReplayProblem('replayLinkMismatch')
  return manifest
}

const readLocation = (manifest: ShellManifest | null): {
  perspective: Perspective | null
  layout: Layout | null
  step: number | null
} => {
  const params = new URLSearchParams(window.location.search)
  const rawPerspective = params.get('perspective')
  const perspective = rawPerspective === 'open'
    ? rawPerspective
    : /^p[1-9]\d*$/.test(rawPerspective ?? '')
      && manifest?.participants.some(
        (player) => `p${player.playerIndex + 1}` === rawPerspective,
      )
      ? rawPerspective as Perspective
      : null
  const rawLayout = params.get('layout')
  const layout = rawLayout === 'timeline' || rawLayout === 'board'
    ? rawLayout
    : null
  const rawStep = Number(params.get('step'))
  const step = Number.isSafeInteger(rawStep)
    && manifest?.steps.some((candidate) => candidate.stepNo === rawStep)
    ? shownStep(manifest, rawStep)
    : null
  return { perspective, layout, step }
}

const updateLocation = (
  perspective: Perspective,
  layout: Layout | null,
  step: number | null,
  frameHash: string | null,
) => {
  const url = new URL(window.location.href)
  url.searchParams.set('perspective', perspective)
  if (layout) url.searchParams.set('layout', layout)
  else url.searchParams.delete('layout')
  if (step !== null && frameHash) {
    url.searchParams.set('step', String(step))
    url.searchParams.set('frame', frameHash)
  } else {
    url.searchParams.delete('step')
    url.searchParams.delete('frame')
  }
  window.history.replaceState(null, '', url)
}

export function ReplayFrame({
  roomId,
  viewerBuildId,
  locale,
  initialLocation,
  setFrame,
  title,
  mode,
  source,
}: {
  roomId: string
  viewerBuildId: string
  locale: string
  initialLocation: ReplayLocation
  setFrame: (node: HTMLIFrameElement | null) => void
  title: string
  mode?: 'reported-evidence'
  source?: ReplayBridgeSource
}) {
  const [retired, setRetired] = useState(false)
  const stopBridge = useRef<(() => void) | undefined>(undefined)
  const [bridge] = useState<ReplayBridgeContext | undefined>(() => {
    if (!isPrereleaseClient()) return undefined
    assertPrereleaseAccess()
    const runtime = getPrereleaseRuntime()
    if (!runtime || !source) throw new Error('replay_bridge_context_missing')
    return { protocolVersion: 1, nonce: Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''),
      environment: 'prerelease', targetId: runtime.targetId, appBuildId: runtime.buildId, generationId: runtime.generationId,
      roomId, viewerBuildId, schemaVersion: source.schemaVersion,
      mode: source.kind === 'reportedEvidence' ? { kind: 'evidence', stepNo: source.stepNo, frameHash: source.frameHash, perspective: source.perspective } : { kind: 'archive' } }
  })
  useEffect(() => {
    if (!bridge) return
    const unsubscribe = subscribePrereleaseAccess(() => {
      try { assertPrereleaseAccess() } catch { stopBridge.current?.(); setRetired(true) }
    })
    return () => { unsubscribe(); stopBridge.current?.() }
  }, [bridge])
  const [src] = useState(() => {
    const params = new URLSearchParams({
      room: roomId,
      perspective: initialLocation.perspective,
      locale,
      api: API_BASE || window.location.origin,
      // Bypass entry HTML cached with the old sandbox CSP.
      policy: '2',
    })
    if (initialLocation.layout) params.set('layout', initialLocation.layout)
    if (initialLocation.step !== null) params.set('step', String(initialLocation.step))
    if (bridge) {
      params.set('bridge', JSON.stringify(bridge))
      params.set('parentOrigin', window.location.origin)
      params.set('viewer', viewerBuildId)
    }
    if (mode) {
      params.set('mode', mode)
      params.set('parentOrigin', window.location.origin)
      params.set('viewer', viewerBuildId)
    }
    return `${API_BASE}/replay-viewers/${viewerBuildId}/index.html?${params}`
  })
  const attachFrame = useCallback((node: HTMLIFrameElement | null) => {
    stopBridge.current?.()
    if (node) {
      if (bridge && source) stopBridge.current = attachReplayBridge(node, bridge, source)
      node.setAttribute('credentialless', '')
      node.src = src
    }
    setFrame(node)
  }, [bridge, setFrame, source, src])

  if (retired) return null
  return (
    <iframe
      ref={attachFrame}
      title={title}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
    />
  )
}

export function ReplayShell({
  context,
}: {
  context: CompletedGameContextDescriptor | Extract<TerminatedGameContextDescriptor, { replayStatus: 'available' }>
}) {
  const { locale, t } = useLocale()
  const [manifest, setManifest] = useState<ShellManifest | null>(null)
  const [verified, setVerified] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [location, setLocation] = useState(() => readLocation(null))
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const setIframe = useCallback((node: HTMLIFrameElement | null) => {
    iframeRef.current = node
  }, [])
  const replay = context.replay

  useEffect(() => {
    if (!replay) return
    const controller = new AbortController()
    const verify = async () => {
      const replayManifest = replay.packageVersion === undefined
        ? await loadV1Manifest(context.roomId, replay, controller.signal)
        : await loadPackageManifest(context.roomId, controller.signal, () => setPreparing(true))
      if (
        replayManifest.roomId !== context.roomId
        || replayManifest.schemaVersion !== replay.schemaVersion
        || replayManifest.viewerBuildId !== replay.viewerBuildId
        || (replayManifest.kind === 'replayPackageManifest'
          && replayManifest.packageVersion !== replay.packageVersion)
      ) throw new Error('replay_manifest_mismatch')

      await verifyReplayViewerBuild(replay.viewerBuildId, controller.signal, replay.schemaVersion, replay.packageVersion)

      setManifest(replayManifest)
      setLocation(readLocation(replayManifest))
      setPreparing(false)
      setProblem(null)
      setVerified(true)
    }
    void verify().catch((reason: unknown) => {
      if (controller.signal.aborted) return
      setProblem(reason instanceof ReplayProblem ? reason.problem : 'viewerUnavailable')
    })
    return () => controller.abort()
  }, [context.roomId, replay])

  useEffect(() => {
    const sync = () => setLocation(readLocation(manifest))
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [manifest])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return
      const data = event.data as Record<string, unknown>
      if (
        data.type !== 'open-agricola-replay-location'
        || (data.layout !== 'timeline' && data.layout !== 'board')
        || (data.perspective !== 'open' && !/^p[1-9]\d*$/.test(String(data.perspective)))
        || !Number.isSafeInteger(data.step)
      ) return
      const perspective = data.perspective as Perspective
      if (
        perspective !== 'open'
        && !manifest?.participants.some(
          (player) => `p${player.playerIndex + 1}` === perspective,
        )
      ) return
      const next = {
        perspective,
        layout: data.layout as Layout,
        step: data.step as number,
      }
      const frameHash = manifest?.steps.find((step) => step.stepNo === next.step)?.frameHash
      if (!frameHash) return
      setLocation(next)
      updateLocation(next.perspective, next.layout, next.step, frameHash)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [manifest])

  const firstStepNo = manifest ? shownStep(manifest, manifest.firstStepNo) : null

  const choosePerspective = (perspective: Perspective) => {
    const next = {
      perspective,
      layout: location.layout,
      step: location.step ?? firstStepNo,
    }
    const frameHash = manifest?.steps.find((step) => step.stepNo === next.step)?.frameHash ?? null
    setLocation(next)
    updateLocation(next.perspective, next.layout, next.step, frameHash)
  }
  const reportStepNo = location.step ?? firstStepNo
  const reportFrameHash = manifest?.steps.find(
    (step) => step.stepNo === reportStepNo,
  )?.frameHash
  const navigation = (
    <div className="replay-shell-nav">
      <BrandMark
        title="Open Agricola"
        className="site-home-brand replay-home-brand"
        titleClassName="site-home-brand__title replay-home-brand__title"
        homeLinkLabel={t('platform.backToLobbyPlain')}
      />
      <div className="site-header-links">
        <SiteCommunityLinks />
        <LocaleSwitcher className="replay-locale-switcher" />
      </div>
    </div>
  )

  const waiting = preparing && !verified && !problem
  if (!replay || problem || waiting) {
    return (
      <main className="replay-shell replay-shell--status">
        {navigation}
        <h1>{t(context.lifecycle === 'terminated' ? 'platform.gameEnd.terminated' : 'platform.gameContext.completedTitle')}</h1>
        {waiting
          ? <p role="status">{t('platform.gameContext.replayPreparing')}</p>
          : <p role="alert">{t(`platform.gameContext.${problem ?? 'viewerUnavailable'}`)}</p>}
        <ol className="replay-results">
          {(context.lifecycle === 'terminated' ? context.termination.players : context.result.players).map((player) => (
            <li key={player.playerIndex}>
              <span>{getPlayerDisplayName(locale, player.displayName, player.playerIndex, player.nameIsDefault)}</span>
              {'score' in player ? <strong>{t('platform.gameContext.score', { score: player.score })}</strong> : null}
            </li>
          ))}
        </ol>
        {new URLSearchParams(window.location.search).has('bugReport')
          ? <BugReportBar roomId={context.roomId} />
          : null}
      </main>
    )
  }
  if (!verified || !manifest) {
    return (
      <main className="replay-shell replay-shell--status">
        {navigation}
        <p>{t('platform.gameContext.verifyingReplay')}</p>
      </main>
    )
  }
  if (!location.perspective) {
    return (
      <main className="replay-shell replay-shell--chooser">
        {navigation}
        <header>
          <p>{t('platform.gameContext.room', { id: context.roomId })}</p>
          <h1>{t(context.lifecycle === 'terminated' ? 'platform.gameEnd.terminated' : 'platform.gameContext.completedTitle')}</h1>
          <p>{t('platform.gameContext.choosePerspective')}</p>
        </header>
        <ol className="replay-results">
          {(context.lifecycle === 'terminated' ? context.termination.players : context.result.players).map((player) => (
            <li key={player.playerIndex}>
              <span>{getPlayerDisplayName(locale, player.displayName, player.playerIndex, player.nameIsDefault)}</span>
              {'score' in player ? <strong>{t('platform.gameContext.score', { score: player.score })}</strong> : null}
              <button
                type="button"
                onClick={() => choosePerspective(`p${player.playerIndex + 1}`)}
              >
                {t('platform.gameContext.watchAs', { player: getPlayerDisplayName(locale, player.displayName, player.playerIndex, player.nameIsDefault) })}
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="replay-open-button"
          onClick={() => choosePerspective('open')}
        >
          {t('platform.gameContext.watchOpen')}
        </button>
        {reportStepNo !== null && reportFrameHash ? (
          <BugReportBar
            roomId={context.roomId}
            stepNo={reportStepNo}
            frameHash={reportFrameHash}
          />
        ) : null}
      </main>
    )
  }

  return (
    <main className="replay-shell replay-shell--viewer">
      {navigation}
      <ReplayFrame
        source={manifest}
        key={`${context.roomId}:${replay.viewerBuildId}:${locale}`}
        roomId={context.roomId}
        viewerBuildId={replay.viewerBuildId}
        locale={locale}
        initialLocation={location as ReplayLocation}
        setFrame={setIframe}
        title={t('platform.gameContext.replayFrameTitle')}
      />
      {reportStepNo !== null && reportFrameHash ? (
        <BugReportBar
          roomId={context.roomId}
          stepNo={reportStepNo}
          frameHash={reportFrameHash}
        />
      ) : null}
    </main>
  )
}
