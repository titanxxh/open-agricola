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

const step = (stepNo: number, checkpointStepNo = stepNo) => ({
  stepNo,
  roomVersion: stepNo,
  checkpointStepNo,
  playerIndex: null,
  commandType: 'initial',
  intent: {},
  frameHash: String(stepNo).padStart(64, '0'),
  createdAt: stepNo,
})

const manifest = (steps: ReturnType<typeof step>[], corruptRanges: Array<{
  firstStepNo: number
  lastStepNo: number
  nextCheckpointStepNo?: number
}> = []) => ({
  ok: true as const,
  kind: 'replayManifest' as const,
  apiVersion: 1 as const,
  roomId: 'room-1',
  schemaVersion: 1,
  viewerBuildId: 'a'.repeat(64),
  gameBuildId: 'game-1',
  firstStepNo: 0,
  lastStepNo: steps.at(-1)?.stepNo ?? 0,
  missingPrefix: false,
  participants: [{ playerIndex: 0, displayName: 'Alice' }],
  segments: steps.map((entry) => ({
    checkpointStepNo: entry.checkpointStepNo,
    firstStepNo: entry.stepNo,
    lastStepNo: entry.stepNo,
  })),
  steps,
  corruptRanges,
  customCards: [],
})

const response = (body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body)))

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

  it('retries a failed segment when the current timeline step is selected again', async () => {
    window.history.replaceState(
      null,
      '',
      '/?room=room-1&perspective=open&locale=en&api=https%3A%2F%2Fapi.test',
    )
    const unavailable = {
      ok: false,
      code: 'replay_segment_unavailable',
      message: 'temporary failure',
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(manifest([step(0)])))
      .mockImplementationOnce(() => response(unavailable))
      .mockImplementationOnce(() => response(unavailable))

    render(<ReplayViewer locale="en" />)
    await screen.findByText('replay_segment_unavailable')
    fireEvent.click(screen.getByText('000').closest('button')!)

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
  })

  it('fetches only the settled slider segment and aborts it if the slider moves again', async () => {
    window.history.replaceState(null, '', '/?room=room-1&perspective=open')
    const steps = [step(0), step(1), step(2), step(3)]
    const segment = (entry: ReturnType<typeof step>) => response({
      ok: true,
      checkpointStepNo: entry.checkpointStepNo,
      steps: [{ ...entry, frame: { players: [] } }],
    })
    const pending = Promise.withResolvers<Response>()
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(manifest(steps)))
      .mockImplementationOnce(() => segment(step(0)))
      .mockImplementationOnce(() => pending.promise)
      .mockImplementationOnce(() => segment(step(3)))

    render(<ReplayViewer locale="en" />)
    await screen.findByText('visible replay frame')
    vi.useFakeTimers()
    const slider = screen.getByRole('slider', { name: 'Step' })
    const scrubTo = (value: string) => fireEvent.change(slider, { target: { value } })
    const advance = async (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

    scrubTo('1')
    await advance(125)
    scrubTo('2')
    await advance(249)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await advance(1)
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringMatching(/\/segments\/2$/), expect.anything())
    const signal = fetchMock.mock.lastCall?.[1]?.signal
    expect(signal?.aborted).toBe(false)

    scrubTo('3')
    expect(signal?.aborted).toBe(true)
    await advance(250)
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringMatching(/\/segments\/3$/), expect.anything())
    await act(() => pending.resolve(new Response(JSON.stringify({
      ok: false,
      code: 'replay_segment_unavailable',
    }))))
    expect(screen.queryByText('replay_segment_unavailable')).not.toBeInTheDocument()

    scrubTo('0')
    await advance(250)
    expect(screen.getByText('visible replay frame')).toBeVisible()
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('stops automatic playback before a corrupt gap', async () => {
    window.history.replaceState(
      null,
      '',
      '/?room=room-1&perspective=open&locale=en&api=https%3A%2F%2Fapi.test',
    )
    const first = step(0)
    const next = step(2)
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(manifest(
        [first, next],
        [{ firstStepNo: 1, lastStepNo: 1, nextCheckpointStepNo: 2 }],
      )))
      .mockImplementationOnce(() => response({
        ok: true,
        kind: 'replaySegment',
        apiVersion: 1,
        roomId: 'room-1',
        schemaVersion: 1,
        viewerBuildId: 'a'.repeat(64),
        checkpointStepNo: 0,
        steps: [{ ...first, frame: { players: [] } }],
      }))

    render(<ReplayViewer locale="en" />)
    await screen.findByText('visible replay frame')
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(new URLSearchParams(window.location.search).get('step')).toBe('0')
    fireEvent.change(screen.getByRole('slider', { name: 'Step' }), {
      target: { value: '1' },
    })
    expect(new URLSearchParams(window.location.search).get('step')).toBe('0')
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Play' })).toBeVisible()
      expect(new URLSearchParams(window.location.search).get('step')).toBe('0')
    })
  })

  it('shows archived scoring on a game-over frame', async () => {
    window.history.replaceState(
      null,
      '',
      '/?room=room-1&perspective=open&locale=en&api=https%3A%2F%2Fapi.test',
    )
    const final = step(0)
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(manifest([final])))
      .mockImplementationOnce(() => response({
        ok: true,
        kind: 'replaySegment',
        apiVersion: 1,
        roomId: 'room-1',
        schemaVersion: 1,
        viewerBuildId: 'a'.repeat(64),
        checkpointStepNo: 0,
        steps: [{
          ...final,
          frame: {
            players: [],
            gameOver: true,
            scores: [{
              playerId: 'p1',
              playerName: 'Alice',
              categories: [],
              total: 12,
            }],
          },
        }],
      }))

    render(<ReplayViewer locale="en" />)
    await screen.findByText('Scoring Pad')
    expect(screen.getByText('+12')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText('Scoring Pad')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Final scores' }))
    expect(screen.getByText('Scoring Pad')).toBeVisible()
  })
})
