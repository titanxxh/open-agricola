import { bridgeFromLocation, type ReplayBridgeTransport } from './bridge-transport'
import { t as translateMessage } from '../../shared/i18n'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getPlayerDisplayName } from '../../client/utils/player-name'
import type { Locale } from '../../shared/i18n'
import type {
  ReportedEvidence,
  ReportedEvidenceViewerDataMessage,
  ReportedEvidenceViewerReadyMessage,
  ReplayUnavailableError,
} from '../../shared/contract/protocol/replay'
import { ReplayPackageSegmentDecoder } from '../../shared/replay-package/decoder'
import type {
  ReplayPackageManifest,
  ReplayPackageSegmentDescriptor,
  ReplayPackageUnavailableRange,
} from '../../shared/replay-package/format'
import { createReplayNameResolver } from '../../shared/replay-package/names'
import {
  nearestViewableStep,
  replayPackageSegmentAt,
  viewableReplaySteps,
} from '../../shared/replay-package/navigation'
import {
  fetchReplayPackageManifest,
  fetchReplayPackageSegment,
  httpReplayPackageReader,
  prefetchReplayPackageSegment,
  type ReplayPackageReader,
} from '../../client/services/replay-package'
import { registerCustomCardMetadata } from '../../shared/cards/custom-card-metadata'
import { ScoringPad } from '../../client/components/board/ScoringPad'
import { ReplayBoard } from './ReplayBoard'
import {
  frameForPerspective,
  intentForPerspective,
  replayAssetUrl,
  resolveLayout,
  validPerspective,
} from './model'
import { SegmentPrefetch } from './segment-prefetch'
import type { ReplayLayout, ReplayPerspective } from './types'

const labels = (locale: string) => ({ "title": translateMessage(locale, "ui.copy.ReplayViewer.game_archive_fee7cb"), "choose": translateMessage(locale, "ui.copy.ReplayViewer.choose_a_perspective_to_open_this_replay_44c8b4"), "open": translateMessage(locale, "ui.copy.ReplayViewer.open_information_fc2521"), "timeline": translateMessage(locale, "ui.copy.ReplayViewer.timeline_first_ee2519"), "board": translateMessage(locale, "ui.copy.ReplayViewer.board_first_49810f"), "play": translateMessage(locale, "ui.copy.ReplayViewer.play_2f621d"), "pause": translateMessage(locale, "ui.copy.ReplayViewer.pause_c65f06"), "previous": translateMessage(locale, "ui.copy.ReplayViewer.previous_2c0f2a"), "next": translateMessage(locale, "ui.copy.ReplayViewer.next_b52706"), "loading": translateMessage(locale, "ui.copy.ReplayViewer.opening_archive_cbcdcf"), "unavailable": translateMessage(locale, "ui.copy.ReplayViewer.this_replay_range_is_unavailable_5ab826"), "preparing": translateMessage(locale, "platform.gameContext.replayPreparing"), "replayUnavailable": translateMessage(locale, "platform.gameContext.replayUnavailable"), "evidence": translateMessage(locale, "ui.copy.ReplayViewer.frame_evidence_d38efd"), "actor": translateMessage(locale, "ui.copy.ReplayViewer.actor_c3823b"), "command": translateMessage(locale, "ui.copy.ReplayViewer.command_9cfdf5"), "intent": translateMessage(locale, "ui.copy.ReplayViewer.intent_6f9f82"), "round": translateMessage(locale, "ui.copy.ReplayViewer.round_a7a6c3"), "step": translateMessage(locale, "ui.copy.ReplayViewer.step_f2fb72"), "frameHash": translateMessage(locale, "ui.copy.ReplayViewer.frame_hash_4c9bf7"), "hiddenIntent": translateMessage(locale, "ui.copy.ReplayViewer.hidden_for_this_perspective_874967"), "scores": translateMessage(locale, "ui.copy.ReplayViewer.final_scores_81e002") })

type LocationMessage = {
  type: 'open-agricola-replay-location'
  perspective: ReplayPerspective
  layout: ReplayLayout
  step: number
}

const readInitialStep = (manifest: ReplayPackageManifest): number => {
  const raw = new URLSearchParams(window.location.search).get('step')
  return raw !== null && /^(0|[1-9]\d*)$/.test(raw) ? Number(raw) : manifest.firstStepNo
}

function ReportedEvidenceViewer({ locale, bridge }: { locale: Locale; bridge?: ReplayBridgeTransport }) {
  const params = new URLSearchParams(window.location.search)
  const roomId = params.get('room') ?? ''
  const viewerBuildId = params.get('viewer') ?? ''
  const perspective = params.get('perspective') ?? ''
  const stepNo = Number(params.get('step'))
  const apiBase = (params.get('api') ?? window.location.origin).replace(/\/$/, '')
  const text = labels(locale)
  const [evidence, setEvidence] = useState<ReportedEvidence | null>(null)
  let parentOrigin = ''
  try {
    parentOrigin = new URL(params.get('parentOrigin') ?? '').origin
  } catch {
    parentOrigin = ''
  }

  useEffect(() => {
    if (bridge) {
      const controller = new AbortController()
      void bridge.read({ kind: 'evidence' }, controller.signal).then(async response => {
        const next = await response.json() as ReportedEvidence
        if (!next.ok || next.kind !== 'reportedEvidence' || next.roomId !== roomId || next.viewerBuildId !== viewerBuildId
          || next.schemaVersion !== bridge.context.schemaVersion || next.stepNo !== stepNo || next.perspective !== perspective
          || bridge.context.mode.kind !== 'evidence' || next.frameHash !== bridge.context.mode.frameHash) throw new Error('evidence_context_mismatch')
        await bridge.cards(next.customCards, controller.signal)
        if (bridge.check() && !controller.signal.aborted) setEvidence(next)
      }).catch(() => { if (!controller.signal.aborted) bridge.close() })
      return () => controller.abort()
    }
    if (!parentOrigin) return
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== parentOrigin) return
      const message = event.data as Partial<ReportedEvidenceViewerDataMessage>
      const next = message.evidence
      if (
        message.type !== 'open-agricola-reported-evidence'
        || !next?.ok
        || next.kind !== 'reportedEvidence'
        || next.roomId !== roomId
        || next.viewerBuildId !== viewerBuildId
        || next.perspective !== perspective
        || next.stepNo !== stepNo
        || !/^[a-f0-9]{64}$/.test(next.frameHash)
        || !Array.isArray(next.customCards)
      ) return
      next.customCards.forEach((card) => registerCustomCardMetadata({
        ...card,
        artUrl: replayAssetUrl(card.artUrl, apiBase),
      }))
      setEvidence(next)
    }
    window.addEventListener('message', onMessage)
    window.parent.postMessage({
      type: 'open-agricola-reported-evidence-ready',
    } satisfies ReportedEvidenceViewerReadyMessage, parentOrigin)
    return () => window.removeEventListener('message', onMessage)
  }, [apiBase, bridge, parentOrigin, perspective, roomId, stepNo, viewerBuildId])

  if (!evidence) {
    return <main className="replay-loading">{text.loading}</main>
  }
  return (
    <main className="replay-app replay-app--board">
      <section className="replay-stage">
        <ReplayBoard
          frame={evidence.frame}
          locale={locale}
          perspective={evidence.perspective}
        />
      </section>
      <aside className="replay-evidence" aria-label={text.evidence}>
        <h2>{text.evidence}</h2>
        <dl>
          <div><dt>{text.step}</dt><dd>{evidence.stepNo}</dd></div>
          <div className="replay-evidence__wide">
            <dt>{text.frameHash}</dt>
            <dd><code>{evidence.frameHash}</code></dd>
          </div>
        </dl>
      </aside>
    </main>
  )
}

const SCRUB_SEGMENT_DELAY_MS = 250
const PREFETCH_DISTANCE_STEPS = 8

const skippedSegment = (segment: ReplayPackageSegmentDescriptor): ReplayPackageUnavailableRange => ({
  firstStepNo: segment.firstStepNo,
  lastStepNo: segment.lastStepNo,
  reason: 'damaged',
})

type StepOrigin = 'forward' | 'jump' | 'slider'

function ArchiveReplayViewer({ locale, bridge }: { locale: Locale; bridge?: ReplayBridgeTransport }) {
  const params = new URLSearchParams(window.location.search)
  const roomId = params.get('room') ?? ''
  const apiBase = (params.get('api') ?? window.location.origin).replace(/\/$/, '')
  const text = labels(locale)
  const [manifest, setManifest] = useState<ReplayPackageManifest | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState<ReplayUnavailableError | null>(() => roomId
    ? null
    : { ok: false, code: 'invalid_context_link', message: 'Missing room id' })
  const [decoder, setDecoder] = useState<ReplayPackageSegmentDecoder | null>(null)
  const [unreadable, setUnreadable] = useState<ReplayPackageUnavailableRange[]>([])
  const [perspective, setPerspective] = useState<ReplayPerspective | null>(null)
  const [layout, setLayout] = useState<ReplayLayout>(() =>
    resolveLayout(params.get('layout'), window.innerWidth),
  )
  const [selection, setSelection] = useState<{ stepNo: number; origin: StepOrigin; jumps: number }>(
    { stepNo: 0, origin: 'jump', jumps: 0 },
  )
  const [playing, setPlaying] = useState(false)
  const [showScores, setShowScores] = useState(true)
  const [segmentRetry, setSegmentRetry] = useState(0)
  const [prefetch] = useState(() => new SegmentPrefetch())
  const reader = useMemo<ReplayPackageReader>(
    () => bridge ? (read, signal) => bridge.read(read, signal) : httpReplayPackageReader(apiBase, roomId),
    [apiBase, bridge, roomId],
  )

  useEffect(() => {
    if (!roomId) return
    const requestedPerspective = new URLSearchParams(window.location.search).get('perspective')
    const controller = new AbortController()
    fetchReplayPackageManifest(reader, controller.signal, () => setPreparing(true))
      .then(async (response) => {
        if (controller.signal.aborted) return
        if (!response.ok) {
          setError(response)
          return
        }
        if (bridge) await bridge.cards(response.customCards, controller.signal)
        else response.customCards.forEach((card) => registerCustomCardMetadata({
          ...card,
          artUrl: replayAssetUrl(card.artUrl, apiBase),
        }))
        if (controller.signal.aborted || bridge && !bridge.check()) return
        setManifest(response)
        setPerspective(validPerspective(requestedPerspective, response))
        setSelection({ stepNo: readInitialStep(response), origin: 'jump', jumps: 0 })
      })
      .catch(() => {
        if (controller.signal.aborted) return
        if (bridge) { bridge.close(); return }
        setError({ ok: false, code: 'viewer_unavailable', message: 'Replay manifest is unavailable' })
      })
    return () => controller.abort()
  }, [apiBase, bridge, reader, roomId])

  const unavailable = useMemo(
    () => [...manifest?.unavailable ?? [], ...unreadable],
    [manifest, unreadable],
  )
  const viewable = useMemo(
    () => manifest ? viewableReplaySteps({ ...manifest, unavailable }) : [],
    [manifest, unavailable],
  )
  const stepNo = nearestViewableStep(viewable, selection.stepNo) ?? selection.stepNo
  const stepIndex = viewable.indexOf(stepNo)
  const previousStepNo = viewable[stepIndex - 1]
  const nextStepNo = stepIndex < 0 ? undefined : viewable[stepIndex + 1]

  const segment = manifest && stepIndex >= 0 ? replayPackageSegmentAt(manifest, stepNo) : null
  const loaded = segment !== null && decoder?.firstStepNo === segment.firstStepNo
  const { origin, jumps } = selection
  const fromSlider = origin === 'slider'
  const openSegment = useCallback((target: ReplayPackageSegmentDescriptor, json: string) => {
    try {
      const next = new ReplayPackageSegmentDecoder(json)
      if (next.firstStepNo !== target.firstStepNo || next.lastStepNo !== target.lastStepNo) {
        throw new Error('Replay package segment covers other steps')
      }
      setDecoder(next)
      setError(null)
    } catch {
      setUnreadable((current) => [...current, skippedSegment(target)])
    }
  }, [])
  useEffect(() => {
    if (!segment || loaded) return
    const controller = new AbortController()
    const loadSegment = async () => {
      const prefetched = await prefetch.take(segment, controller.signal)
      if (controller.signal.aborted) return
      const result = prefetched === null
        ? await fetchReplayPackageSegment(reader, segment, controller.signal)
        : { json: prefetched }
      if (controller.signal.aborted) return
      if ('json' in result) {
        openSegment(segment, result.json)
      } else if (result.missing) {
        setUnreadable((current) => [...current, skippedSegment(segment)])
      } else {
        setError(result.error)
        setPlaying(false)
      }
    }
    const load = () => void loadSegment().catch(() => {
      if (controller.signal.aborted) return
      setError({ ok: false, code: 'replay_segment_unavailable', message: 'Replay segment is unavailable' })
      setPlaying(false)
    })
    if (!fromSlider) {
      load()
      return () => controller.abort()
    }
    const timer = window.setTimeout(load, SCRUB_SEGMENT_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [fromSlider, loaded, openSegment, prefetch, reader, segment, segmentRetry])

  const stepAfterSegment = segment ? viewable.find((candidate) => candidate > segment.lastStepNo) : undefined
  const nextSegment = manifest && stepAfterSegment !== undefined
    ? replayPackageSegmentAt(manifest, stepAfterSegment)
    : null
  const prefetchWanted = loaded
    && (origin === 'forward' || (playing && origin === 'jump'))
    && segment.lastStepNo - stepNo <= PREFETCH_DISTANCE_STEPS
  useEffect(() => {
    if (!prefetchWanted || !nextSegment) return
    prefetch.start(nextSegment, (signal) => prefetchReplayPackageSegment(reader, nextSegment, signal))
  }, [jumps, nextSegment, prefetch, prefetchWanted, reader])
  useEffect(() => () => prefetch.cancel(), [prefetch])

  const resolveNames = useMemo(
    () => createReplayNameResolver(manifest?.participants ?? []),
    [manifest],
  )
  const frame = useMemo(() => {
    if (!loaded || !decoder) return null
    try {
      return resolveNames(decoder.frameAt(stepNo))
    } catch {
      return null
    }
  }, [decoder, loaded, resolveNames, stepNo])
  if (loaded && !frame && decoder && !unreadable.some((range) =>
    range.firstStepNo === stepNo && range.lastStepNo === decoder.lastStepNo)) {
    setUnreadable([...unreadable, { firstStepNo: stepNo, lastStepNo: decoder.lastStepNo, reason: 'damaged' }])
  }
  const current = frame ? manifest?.steps.find((step) => step.stepNo === stepNo) : undefined

  const selectStep = useCallback((target: number, origin: StepOrigin = 'jump') => {
    if (error) setSegmentRetry((value) => value + 1)
    if (origin !== 'forward') prefetch.cancel()
    setError(null)
    setSelection((current) => ({
      stepNo: target,
      origin,
      jumps: origin === 'forward' ? current.jumps : current.jumps + 1,
    }))
    const shown = nearestViewableStep(viewable, target)
    const targetSegment = manifest && shown !== null ? replayPackageSegmentAt(manifest, shown) : null
    const ready = targetSegment ? prefetch.takeReady(targetSegment) : null
    if (targetSegment && ready !== null) openSegment(targetSegment, ready)
  }, [error, manifest, openSegment, prefetch, viewable])
  const move = useCallback((delta: -1 | 1) => {
    const target = delta < 0 ? previousStepNo : nextStepNo
    if (target !== undefined) selectStep(target, delta < 0 ? 'jump' : 'forward')
  }, [nextStepNo, previousStepNo, selectStep])

  if (playing && manifest && current && nextStepNo === undefined) {
    setPlaying(false)
  }
  useEffect(() => {
    if (!playing || !manifest || !current || nextStepNo === undefined) return
    const timer = window.setTimeout(() => selectStep(nextStepNo, 'forward'), 1200)
    return () => window.clearTimeout(timer)
  }, [current, manifest, nextStepNo, playing, selectStep])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
      if (event.key === 'ArrowLeft') move(-1)
      if (event.key === 'ArrowRight') move(1)
      if (event.key === 'Home' && manifest) selectStep(manifest.firstStepNo)
      if (event.key === 'End' && manifest) selectStep(manifest.lastStepNo)
      if (event.key === ' ') {
        event.preventDefault()
        setPlaying((value) => !value)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [manifest, move, selectStep])

  useEffect(() => {
    if (!manifest || !perspective || stepIndex < 0) return
    const url = new URL(window.location.href)
    url.searchParams.set('perspective', perspective)
    url.searchParams.set('layout', layout)
    url.searchParams.set('step', String(stepNo))
    window.history.replaceState(null, '', url)
    window.parent.postMessage({
      type: 'open-agricola-replay-location',
      perspective,
      layout,
      step: stepNo,
    } satisfies LocationMessage, '*')
  }, [layout, manifest, perspective, stepIndex, stepNo])

  const visibleFrame = useMemo(
    () => frame && perspective
      ? frameForPerspective(frame, perspective)
      : null,
    [frame, perspective],
  )
  const participantName = (playerIndex: number): string => {
    const player = manifest?.participants.find((candidate) => candidate.playerIndex === playerIndex)
    return getPlayerDisplayName(locale, player?.displayName, playerIndex, player?.nameIsDefault)
  }
  const actor = current?.playerIndex === null || current?.playerIndex === undefined
    ? '—'
    : participantName(current.playerIndex)
  const visibleIntent = current && perspective
    ? intentForPerspective(current, perspective)
    : undefined
  const scores = visibleFrame?.gameOver ? visibleFrame.scores : undefined

  if (!manifest && !error) {
    return <main className="replay-loading">{preparing ? text.preparing : text.loading}</main>
  }
  if (!manifest || viewable.length === 0) {
    return (
      <main className="replay-loading replay-error">
        <span>{text.replayUnavailable}</span>
        {error ? <small>{error.code}</small> : null}
      </main>
    )
  }
  if (!perspective) {
    return (
      <main className="replay-loading">
        <h1>{text.title}</h1>
        <p>{text.choose}</p>
      </main>
    )
  }

  return (
    <main className={`replay-app replay-app--${layout}`}>
      <header className="replay-header">
        <div>
          <p className="replay-kicker">{text.title}</p>
          <h1>{roomId}</h1>
        </div>
        <div className="replay-header__controls">
          <label>
            <span className="sr-only">{text.choose}</span>
            <select
              aria-label={text.choose}
              value={perspective}
              onChange={(event) => setPerspective(event.target.value as ReplayPerspective)}
            >
              {manifest.participants.map((player) => (
                <option key={player.playerIndex} value={`p${player.playerIndex + 1}`}>
                  {participantName(player.playerIndex)}
                </option>
              ))}
              <option value="open">{text.open}</option>
            </select>
          </label>
          <button
            type="button"
            className="replay-layout-toggle"
            onClick={() => setLayout((value) => value === 'timeline' ? 'board' : 'timeline')}
          >
            {layout === 'timeline' ? text.board : text.timeline}
          </button>
          {scores?.length ? (
            <button type="button" onClick={() => setShowScores(true)}>
              {text.scores}
            </button>
          ) : null}
        </div>
      </header>

      {(unavailable.length > 0 || error) && (
        <div className="replay-warning-stack">
          {unavailable.map((range) => (
            <div
              key={`${range.firstStepNo}-${range.lastStepNo}`}
              className="replay-warning replay-warning--error"
            >
              {text.unavailable} {range.firstStepNo}–{range.lastStepNo}
            </div>
          ))}
          {error && (
            <div className="replay-warning replay-warning--error">
              <strong>{error.code}</strong> {error.message || text.unavailable}
            </div>
          )}
        </div>
      )}

      <section className="replay-timeline" aria-label={text.timeline}>
        <ol>
          {manifest.steps.map((step) => (
            <li key={step.stepNo}>
              <button
                type="button"
                className={step.stepNo === stepNo ? 'is-current' : ''}
                aria-current={step.stepNo === stepNo ? 'step' : undefined}
                onClick={() => selectStep(step.stepNo)}
              >
                <span>{String(step.stepNo).padStart(3, '0')}</span>
                <strong>{step.commandType}</strong>
                <small>
                  {step.playerIndex === null
                    ? 'SYSTEM'
                    : participantName(step.playerIndex)}
                </small>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="replay-stage">
        {visibleFrame
          ? (
              <ReplayBoard
                key={perspective}
                frame={visibleFrame}
                locale={locale}
                perspective={perspective}
              />
            )
          : <div className="replay-frame-loading">{text.loading}</div>}
      </section>

      <aside className="replay-evidence" aria-label={text.evidence}>
        <h2>{text.evidence}</h2>
        <dl>
          <div><dt>{text.step}</dt><dd>{current?.stepNo ?? stepNo}</dd></div>
          <div><dt>{text.round}</dt><dd>{visibleFrame?.round ?? '—'}</dd></div>
          <div><dt>{text.actor}</dt><dd>{actor}</dd></div>
          <div><dt>{text.command}</dt><dd>{current?.commandType ?? '—'}</dd></div>
          <div className="replay-evidence__wide">
            <dt>{text.intent}</dt>
            <dd>
              <code>
                {current
                  ? visibleIntent === undefined
                    ? text.hiddenIntent
                    : JSON.stringify(visibleIntent)
                  : '—'}
              </code>
            </dd>
          </div>
          <div className="replay-evidence__wide">
            <dt>{text.frameHash}</dt>
            <dd><code>{current?.frameHash ?? '—'}</code></dd>
          </div>
        </dl>
      </aside>

      <footer className="replay-transport">
        <button type="button" onClick={() => move(-1)} disabled={previousStepNo === undefined}>
          {text.previous}
        </button>
        <button type="button" className="replay-play" onClick={() => setPlaying((value) => !value)}>
          {playing ? text.pause : text.play}
        </button>
        <button
          type="button"
          onClick={() => move(1)}
          disabled={nextStepNo === undefined}
        >
          {text.next}
        </button>
        <input
          aria-label={text.step}
          type="range"
          min={0}
          max={Math.max(0, viewable.length - 1)}
          value={Math.max(0, stepIndex)}
          onChange={(event) => {
            const target = viewable[Number(event.target.value)]
            if (target !== undefined) selectStep(target, 'slider')
          }}
        />
        <output>{stepNo} / {manifest.lastStepNo}</output>
      </footer>
      {scores?.length && showScores ? (
        <ScoringPad
          locale={locale}
          scores={scores}
          teamScores={visibleFrame?.teamScores}
          teamConfiguration={visibleFrame?.team?.configuration}
          players={visibleFrame?.players ?? []}
          onClose={() => setShowScores(false)}
          showDraftHistory
        />
      ) : null}
    </main>
  )
}

export function ReplayViewer({ locale }: { locale: Locale }) {
  const privateMode = new URLSearchParams(window.location.search).has('bridge')
  const [state, setState] = useState<{ kind: 'public' } | { kind: 'checking' } | { kind: 'active'; bridge: ReplayBridgeTransport } | { kind: 'closed' }>(() => privateMode ? { kind: 'checking' } : { kind: 'public' })
  useEffect(() => {
    if (!privateMode) return
    let bridge: ReplayBridgeTransport | null = null
    let mounted = true
    const publish = (next: { kind: 'active'; bridge: ReplayBridgeTransport } | { kind: 'closed' }) => {
      void Promise.resolve().then(() => { if (mounted) setState(next) })
    }
    try {
      bridge = bridgeFromLocation()
      if (!bridge) throw new Error('bridge_missing')
      const current = bridge
      const unsubscribe = current.subscribe(() => setState({ kind: 'closed' }))
      publish({ kind: 'active', bridge: current })
      return () => { mounted = false; unsubscribe(); current.close() }
    } catch { bridge?.close(); publish({ kind: 'closed' }) }
  }, [privateMode])
  if (state.kind === 'checking' || state.kind === 'closed') return <main className="replay-loading">{labels(locale).unavailable}</main>
  const bridge = state.kind === 'active' ? state.bridge : undefined
  return new URLSearchParams(window.location.search).get('mode') === 'reported-evidence'
    ? <ReportedEvidenceViewer locale={locale} bridge={bridge} />
    : <ArchiveReplayViewer locale={locale} bridge={bridge} />
}
