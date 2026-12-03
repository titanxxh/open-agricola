// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReplayViewer } from '../../../replay-viewer/src/ReplayViewer'

const viewerMocks = vi.hoisted(() => ({
  registerCustomCardMetadata: vi.fn(),
  replayBoardProps: null as Record<string, unknown> | null,
}))

vi.mock('../../../shared/cards/custom-card-metadata', () => ({
  registerCustomCardMetadata: viewerMocks.registerCustomCardMetadata,
}))

vi.mock('../../../replay-viewer/src/ReplayBoard', () => ({
  ReplayBoard: (props: Record<string, unknown>) => {
    viewerMocks.replayBoardProps = props
    return <div>visible replay frame</div>
  },
}))

const ROOM = '/?room=room-1&perspective=open&locale=en&api=https%3A%2F%2Fapi.test'
const API = 'https://api.test/api/v1/replays/room-1/package'
const hash = (segmentNo: number) => String(segmentNo).padStart(64, 'a')

/** Each inner array lists one segment's steps. Frames differ only in `round`. */
const publishedPackage = (
  segments: number[][],
  { unavailable = [] as Array<{ firstStepNo: number; lastStepNo: number; reason: 'damaged' | 'too_large' }>, frame = {} as object } = {},
) => {
  const lastStepNo = Math.max(...segments.flat(), ...unavailable.map((range) => range.lastStepNo), 0)
  return {
    manifest: {
      ok: true as const,
      kind: 'replayPackageManifest' as const,
      packageVersion: 1,
      roomId: 'room-1',
      schemaVersion: 1,
      viewerBuildId: 'a'.repeat(64),
      gameBuildId: 'game-1',
      firstStepNo: 0,
      lastStepNo,
      missingPrefix: false,
      participants: [{ playerIndex: 0, displayName: 'Alice' }],
      customCards: [],
      segments: segments.map((steps, segmentNo) => ({
        segmentNo, firstStepNo: steps[0]!, lastStepNo: steps.at(-1)!, contentHash: hash(segmentNo), gzipBytes: 1, uncompressedBytes: 1,
      })),
      steps: Array.from({ length: lastStepNo + 1 }, (_, stepNo) => ({
        stepNo, roomVersion: stepNo, playerIndex: null, commandType: 'initial', intent: {},
        frameHash: String(stepNo).padStart(64, '0'), createdAt: stepNo,
      })),
      unavailable,
    },
    segments: segments.map((steps) => ({
      packageVersion: 1,
      firstStepNo: steps[0]!,
      frame: { round: steps[0], players: [{ id: 'p1', name: '@seats:0' }], ...frame },
      patches: steps.slice(1).map((stepNo) => [{ op: 'replace', path: '/round', value: stepNo }]),
    })),
  }
}

const failure = (status: number, code: string, retryAfter?: number) =>
  new Response(JSON.stringify({ ok: false, code, message: code }), {
    status, headers: retryAfter === undefined ? {} : { 'Retry-After': String(retryAfter) },
  })

type Reply = () => Response | Promise<Response>
/** Serves the package; `replies` answer first, one per request whose URL ends with the key. */
const serve = (published: ReturnType<typeof publishedPackage>, replies: Record<string, Reply[]> = {}) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = String(input).replace(API, '')
    const reply = replies[path]?.shift()
    if (reply) return reply()
    if (path === '/manifest') return new Response(JSON.stringify(published.manifest))
    const segmentNo = Number(/^\/segments\/(\d+)\//.exec(path)?.[1])
    expect(path).toBe(`/segments/${segmentNo}/${hash(segmentNo)}`)
    return new Response(JSON.stringify(published.segments[segmentNo]))
  })
const segmentUrl = (segmentNo: number) => `/segments/${segmentNo}/${hash(segmentNo)}`
const requests = (mock: ReturnType<typeof serve>) => mock.mock.calls.map(([input]) => String(input).replace(API, ''))
const shownRound = () => (viewerMocks.replayBoardProps?.frame as { round?: number } | undefined)?.round
const currentStep = () => new URLSearchParams(window.location.search).get('step')
const next = () => screen.getByRole('button', { name: 'Next' })
const previous = () => screen.getByRole('button', { name: 'Previous' })
const advance = async (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  viewerMocks.registerCustomCardMetadata.mockReset()
  viewerMocks.replayBoardProps = null
  window.history.replaceState(null, '', '/')
})

describe('ReplayViewer recovery', () => {
  it('renders reported evidence supplied by the verified parent', async () => {
    const parentOrigin = window.location.origin
    window.history.replaceState(
      null,
      '',
      '/?mode=reported-evidence&room=room-1&viewer=viewer-1'
        + '&perspective=p2&step=5&locale=en'
        + '&api=https%3A%2F%2Fapi.test'
        + `&parentOrigin=${encodeURIComponent(parentOrigin)}`,
    )
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    const evidence = {
      ok: true,
      kind: 'reportedEvidence',
      apiVersion: 1,
      roomId: 'room-1',
      schemaVersion: 1,
      viewerBuildId: 'viewer-1',
      stepNo: 5,
      frameHash: 'a'.repeat(64),
      perspective: 'p2',
      frame: { players: [{ id: 'p1' }, { id: 'p2' }] },
      customCards: [{
        cardType: 'minor',
        cardJson: {
          id: 'CUSTOM_1',
          name: 'Custom',
          deck: 'X',
          number: 1,
        },
        artUrl: `/replay-assets/${'f'.repeat(64)}`,
      }],
    }

    render(<ReplayViewer locale="en" />)
    fireEvent(window, new MessageEvent('message', {
      source: window.parent,
      origin: parentOrigin,
      data: {
        type: 'open-agricola-reported-evidence',
        evidence,
      },
    }))

    expect(await screen.findByText('visible replay frame')).toBeVisible()
    expect(viewerMocks.replayBoardProps).toMatchObject({
      frame: evidence.frame,
      locale: 'en',
      perspective: 'p2',
    })
    expect(viewerMocks.registerCustomCardMetadata).toHaveBeenCalledWith({
      ...evidence.customCards[0],
      artUrl: `https://api.test/replay-assets/${'f'.repeat(64)}`,
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('plays, steps back and crosses segments without keeping more than one other segment', async () => {
    window.history.replaceState(null, '', ROOM)
    const mock = serve(publishedPackage([[0, 1, 2], [3, 4]]))
    render(<ReplayViewer locale="en" />)
    await waitFor(() => expect(shownRound()).toBe(0))
    // Names come from the manifest, not from the segment.
    expect(viewerMocks.replayBoardProps?.frame).toMatchObject({ players: [{ name: 'Alice' }] })

    for (const round of [1, 2]) {
      fireEvent.click(next())
      await waitFor(() => expect(shownRound()).toBe(round))
    }
    fireEvent.click(previous())
    await waitFor(() => expect(shownRound()).toBe(1))
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(0), segmentUrl(1)])

    fireEvent.click(screen.getByText('004').closest('button')!)
    await waitFor(() => expect(shownRound()).toBe(4))
    fireEvent.click(previous())
    await waitFor(() => expect(shownRound()).toBe(3))
    fireEvent.click(previous())
    await waitFor(() => expect(shownRound()).toBe(2))
    // The segment that was left is not kept.
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(0), segmentUrl(1), segmentUrl(0)])
  })

  it('plays into the next segment without a pause because it was read near the end', async () => {
    vi.useFakeTimers()
    window.history.replaceState(null, '', `${ROOM}&step=0`)
    const steps = Array.from({ length: 12 }, (_, index) => index)
    const mock = serve(publishedPackage([steps, [12, 13]]))
    render(<ReplayViewer locale="en" />)
    await advance(0)
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    const play = async (count: number) => {
      for (let step = 0; step < count; step += 1) await advance(1_200)
    }
    await play(2)
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(0)])
    await play(1)
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(0), segmentUrl(1)])
    await play(8)
    expect(shownRound()).toBe(11)
    const board = screen.getByText('visible replay frame')
    await advance(1_200)
    expect(shownRound()).toBe(12)
    // The board stays in place: nothing was loading in between.
    expect(screen.getByText('visible replay frame')).toBe(board)
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(0), segmentUrl(1)])
  })

  it('continues with the running prefetch when playback reaches its segment', async () => {
    window.history.replaceState(null, '', ROOM)
    const pending = Promise.withResolvers<Response>()
    const published = publishedPackage([[0, 1], [2]])
    const mock = serve(published, { [segmentUrl(1)]: [() => pending.promise] })
    render(<ReplayViewer locale="en" />)
    await waitFor(() => expect(shownRound()).toBe(0))
    fireEvent.click(next())
    fireEvent.click(next())
    await screen.findByText('Opening archive…')
    await act(() => pending.resolve(new Response(JSON.stringify(published.segments[1]))))
    await waitFor(() => expect(shownRound()).toBe(2))
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(0), segmentUrl(1)])
  })

  it.each([
    ['dragging', () => fireEvent.change(screen.getByRole('slider', { name: 'Step' }), { target: { value: '0' } })],
    ['a timeline jump', () => fireEvent.click(screen.getByText('000').closest('button')!)],
    ['stepping back', () => fireEvent.click(previous())],
  ])('cancels a running prefetch on %s', async (_, leave) => {
    window.history.replaceState(null, '', ROOM)
    const mock = serve(publishedPackage([[0, 1, 2], [3]]), { [segmentUrl(1)]: [() => new Promise(() => {})] })
    render(<ReplayViewer locale="en" />)
    await waitFor(() => expect(shownRound()).toBe(0))
    fireEvent.click(next())
    const signal = mock.mock.lastCall?.[1]?.signal
    expect(requests(mock).at(-1)).toBe(segmentUrl(1))
    expect(signal?.aborted).toBe(false)
    leave()
    expect(signal?.aborted).toBe(true)
    expect(shownRound()).toBe(0)

    // Going on reads it again.
    fireEvent.click(next())
    await waitFor(() => expect(requests(mock)).toEqual(['/manifest', segmentUrl(0), segmentUrl(1), segmentUrl(1)]))
  })

  it.each([
    ['cannot connect', () => Promise.reject(new TypeError('offline'))],
    ['meets a rate limit', () => failure(429, 'rate_limited', 60)],
    ['finds no segment', () => failure(503, 'replay_segment_unavailable')],
  ])('keeps playing when a prefetch %s and asks again when the segment is needed', async (_, reply) => {
    window.history.replaceState(null, '', ROOM)
    const mock = serve(publishedPackage([[0, 1, 2], [3]]), { [segmentUrl(1)]: [reply] })
    const { container } = render(<ReplayViewer locale="en" />)
    await waitFor(() => expect(shownRound()).toBe(0))
    for (const round of [1, 2]) {
      fireEvent.click(next())
      await waitFor(() => expect(shownRound()).toBe(round))
      await act(() => Promise.resolve())
    }
    expect(container.querySelector('.replay-warning')).toBeNull()
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(0), segmentUrl(1)])
    fireEvent.click(next())
    await waitFor(() => expect(shownRound()).toBe(3))
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(0), segmentUrl(1), segmentUrl(1)])
    expect(container.querySelector('.replay-warning')).toBeNull()
  })

  it.each([false, true])('bounds the requests of fast scrubbing back and forth (playing: %s)', async (playing) => {
    vi.useFakeTimers()
    window.history.replaceState(null, '', ROOM)
    const segments = Array.from({ length: 10 }, (_, segmentNo) => [segmentNo * 2, segmentNo * 2 + 1])
    const published = publishedPackage(segments)
    let running = 0
    let mostRunning = 0
    const mock = serve(published)
    const answer = mock.getMockImplementation()!
    // Every answer takes 400 ms, so a request the viewer does not cancel overlaps the next one.
    mock.mockImplementation(async (input, init) => {
      mostRunning = Math.max(mostRunning, running += 1)
      try {
        await new Promise<void>((resolve, reject) => {
          setTimeout(resolve, 400)
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        })
      } finally {
        running -= 1
      }
      return answer(input, init)
    })
    render(<ReplayViewer locale="en" />)
    await advance(400)
    await advance(400)
    expect(shownRound()).toBe(0)
    if (playing) fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    const slider = screen.getByRole('slider', { name: 'Step' })
    const before = mock.mock.calls.length
    for (let move = 0; move < 200; move += 1) {
      fireEvent.change(slider, { target: { value: String(move % 2 ? 2 : 17) } })
      await advance(50)
    }
    // Nothing is read while the slider moves.
    expect(mock.mock.calls.length - before).toBe(0)
    await advance(250)
    await advance(400)
    expect(shownRound()).toBe(2)
    expect(mock.mock.calls.length - before).toBe(1)

    // With a pause at each stop: one request per stop.
    for (let move = 0; move < 10; move += 1) {
      fireEvent.change(slider, { target: { value: String(move % 2 ? 2 : 17) } })
      await advance(300)
    }
    expect(mock.mock.calls.length - before).toBeLessThanOrEqual(11)
    expect(mostRunning).toBe(1)
  })

  it('retries a failed segment when the current timeline step is selected again', async () => {
    window.history.replaceState(null, '', ROOM)
    const mock = serve(publishedPackage([[0]]), { [segmentUrl(0)]: [() => Promise.reject(new TypeError('offline'))] })
    render(<ReplayViewer locale="en" />)
    await screen.findByText('replay_segment_unavailable')
    fireEvent.click(screen.getByText('000').closest('button')!)

    await screen.findByText('visible replay frame')
    expect(screen.queryByText('replay_segment_unavailable')).not.toBeInTheDocument()
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(0), segmentUrl(0)])
  })

  it.each([
    ['the timeline', () => fireEvent.click(screen.getByText('003').closest('button')!), 3],
    ['Next', () => fireEvent.click(next()), 2],
    ['Previous', () => { fireEvent.click(screen.getByText('002').closest('button')!); fireEvent.click(previous()) }, 1],
    ['the End key', () => fireEvent.keyDown(window, { key: 'End' }), 3],
    ['the slider', () => fireEvent.change(screen.getByRole('slider', { name: 'Step' }), { target: { value: '2' } }), 2],
  ])('retries a failed segment once when %s selects another of its steps', async (_, select, round) => {
    window.history.replaceState(null, '', `${ROOM}&step=1`)
    const offline: Reply = () => Promise.reject(new TypeError('offline'))
    const mock = serve(publishedPackage([[0], [1, 2, 3]]), { [segmentUrl(1)]: [offline] })
    render(<ReplayViewer locale="en" />)
    await screen.findByText('replay_segment_unavailable')
    select()

    await waitFor(() => expect(shownRound()).toBe(round))
    expect(screen.queryByText('replay_segment_unavailable')).not.toBeInTheDocument()
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(1), segmentUrl(1)])
  })

  it('fetches only the settled slider segment and aborts it if the slider moves again', async () => {
    window.history.replaceState(null, '', ROOM)
    const pending = Promise.withResolvers<Response>()
    const mock = serve(publishedPackage([[0], [1], [2], [3, 4]]), { [segmentUrl(2)]: [() => pending.promise] })
    render(<ReplayViewer locale="en" />)
    await screen.findByText('visible replay frame')
    vi.useFakeTimers()
    const slider = screen.getByRole('slider', { name: 'Step' })
    const scrubTo = (value: string) => fireEvent.change(slider, { target: { value } })

    scrubTo('1')
    await advance(125)
    scrubTo('2')
    await advance(249)
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(0)])
    await advance(1)
    expect(requests(mock).at(-1)).toBe(segmentUrl(2))
    const signal = mock.mock.lastCall?.[1]?.signal
    expect(signal?.aborted).toBe(false)

    scrubTo('3')
    expect(signal?.aborted).toBe(true)
    await advance(125)
    // Moving within one segment keeps its request.
    scrubTo('4')
    await advance(125)
    expect(requests(mock)).toEqual(['/manifest', segmentUrl(0), segmentUrl(2), segmentUrl(3)])
    await act(() => pending.resolve(failure(503, 'replay_segment_unavailable')))
    expect(screen.queryByText('replay_segment_unavailable')).not.toBeInTheDocument()
    expect(shownRound()).toBe(4)
  })

  it('waits for the server before reading the manifest and segments', async () => {
    vi.useFakeTimers()
    window.history.replaceState(null, '', ROOM)
    const mock = serve(publishedPackage([[0]]), {
      '/manifest': [() => failure(503, 'replay_preparing', 10), () => failure(429, 'rate_limited', 3)],
      [segmentUrl(0)]: [() => failure(429, 'rate_limited', 2), () => failure(503, 'replay_segment_unavailable', 2)],
    })
    render(<ReplayViewer locale="en" />)
    await advance(0)
    expect(screen.getByText(/being prepared/)).toBeVisible()
    await advance(9_999)
    expect(requests(mock)).toEqual(['/manifest'])
    await advance(1)
    await advance(3_000)
    expect(requests(mock)).toEqual(['/manifest', '/manifest', '/manifest', segmentUrl(0)])
    await advance(2_000)
    await advance(2_000)
    expect(requests(mock)).toHaveLength(6)
    expect(screen.getByText('visible replay frame')).toBeVisible()
    expect(screen.queryByText('rate_limited')).not.toBeInTheDocument()
  })

  it('says that the replay is unavailable after a final failure', async () => {
    window.history.replaceState(null, '', ROOM)
    const mock = serve(publishedPackage([[0]]), { '/manifest': [() => failure(404, 'replay_unavailable')] })
    render(<ReplayViewer locale="en" />)
    expect(await screen.findByText('This replay is unavailable.')).toBeVisible()
    expect(requests(mock)).toEqual(['/manifest'])
  })

  it('says that the replay is unavailable when no step can be shown', async () => {
    window.history.replaceState(null, '', ROOM)
    serve(publishedPackage([], { unavailable: [{ firstStepNo: 0, lastStepNo: 2, reason: 'damaged' }] }))
    render(<ReplayViewer locale="en" />)
    expect(await screen.findByText('This replay is unavailable.')).toBeVisible()
  })

  it.each([
    { kind: 'a link', search: '&step=1' },
    { kind: 'the timeline', search: '', click: '001' },
    { kind: 'a missing step in a link', search: '&step=2' },
  ])('skips an unavailable range when $kind targets it', async ({ search, click }) => {
    window.history.replaceState(null, '', ROOM + search)
    serve(publishedPackage([[0], [3]], { unavailable: [{ firstStepNo: 1, lastStepNo: 2, reason: 'too_large' }] }))
    render(<ReplayViewer locale="en" />)
    await screen.findByText('visible replay frame')
    if (click) fireEvent.click(screen.getByText(click).closest('button')!)
    await waitFor(() => expect(shownRound()).toBe(3))
    expect(currentStep()).toBe('3')

    fireEvent.click(previous())
    await waitFor(() => expect(shownRound()).toBe(0))
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    await waitFor(() => expect(shownRound()).toBe(3))
    expect(next()).toBeDisabled()
  })

  it('plays on over an unavailable range and stops at the end', async () => {
    vi.useFakeTimers()
    window.history.replaceState(null, '', ROOM)
    serve(publishedPackage([[0], [2]], { unavailable: [{ firstStepNo: 1, lastStepNo: 1, reason: 'damaged' }] }))
    render(<ReplayViewer locale="en" />)
    await advance(0)
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    await advance(1_200)
    expect(currentStep()).toBe('2')
    expect(shownRound()).toBe(2)
    await advance(1_200)
    expect(screen.getByRole('button', { name: 'Play' })).toBeVisible()
  })

  it.each([
    ['is missing', () => failure(503, 'replay_segment_unavailable')],
    ['is not a segment', () => new Response('{"packageVersion":1}')],
    ['covers other steps', () => new Response(JSON.stringify(publishedPackage([[0, 1]]).segments[0]))],
  ])('skips a segment that %s', async (_, reply) => {
    window.history.replaceState(null, '', ROOM)
    serve(publishedPackage([[0], [1, 2], [3]]), { [segmentUrl(1)]: [reply] })
    render(<ReplayViewer locale="en" />)
    await screen.findByText('visible replay frame')
    fireEvent.click(next())
    await waitFor(() => expect(shownRound()).toBe(3))
    expect(screen.getByText(/1–2/)).toBeVisible()
  })

  it('skips the rest of a segment whose changes cannot be applied', async () => {
    window.history.replaceState(null, '', ROOM)
    const published = publishedPackage([[0, 1, 2], [3]])
    published.segments[0]!.patches[1] = [{ op: 'replace', path: '/missing/path', value: 2 }]
    serve(published)
    render(<ReplayViewer locale="en" />)
    await screen.findByText('visible replay frame')
    fireEvent.click(next())
    await waitFor(() => expect(shownRound()).toBe(1))
    fireEvent.click(next())
    await waitFor(() => expect(shownRound()).toBe(3))
    fireEvent.click(previous())
    await waitFor(() => expect(shownRound()).toBe(1))
  })

  it('shows archived scoring on a game-over frame', async () => {
    window.history.replaceState(null, '', ROOM)
    serve(publishedPackage([[0]], { frame: {
      gameOver: true,
      scores: [{ playerId: 'p1', playerName: '@seats:0', categories: [], total: 12 }],
    } }))
    render(<ReplayViewer locale="en" />)
    await screen.findByText('Scoring Pad')
    expect(screen.getByText('+12')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText('Scoring Pad')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Final scores' }))
    expect(screen.getByText('Scoring Pad')).toBeVisible()
  })
})
