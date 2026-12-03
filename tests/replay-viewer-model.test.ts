import { describe, expect, it } from 'vitest'
import { EngineStack } from '../shared/engine'
import { createInitialState } from '../shared/session/state-bootstrap'
import { serializeState } from '../shared/session/serialization'
import type { ReplayPackageManifest } from '../shared/replay-package/format'
import { nearestViewableStep, viewableReplaySteps } from '../shared/replay-package/navigation'
import {
  frameForPerspective,
  intentForPerspective,
  replayAssetUrl,
  resolveLayout,
  validPerspective,
} from '../replay-viewer/src/model'

const manifest = {
  participants: [
    { playerIndex: 0, displayName: 'Alice' },
    { playerIndex: 1, displayName: 'Bob' },
  ],
} as ReplayPackageManifest

describe('replay viewer model', () => {
  it('validates perspectives and applies responsive layout defaults', () => {
    expect(validPerspective('p1', manifest)).toBe('p1')
    expect(validPerspective('p3', manifest)).toBeNull()
    expect(validPerspective('open', manifest)).toBe('open')
    expect(resolveLayout(null, 901)).toBe('timeline')
    expect(resolveLayout(null, 900)).toBe('board')
    expect(resolveLayout('timeline', 320)).toBe('timeline')
  })

  it('skips forward over steps that cannot be shown, and back only at the end', () => {
    const viewable = viewableReplaySteps({
      segments: [{ firstStepNo: 2, lastStepNo: 3 }, { firstStepNo: 6, lastStepNo: 6 }],
      steps: [0, 1, 2, 3, 5, 6, 7].map((stepNo) => ({ stepNo })),
      unavailable: [{ firstStepNo: 3, lastStepNo: 3, reason: 'damaged' }],
    } as unknown as ReplayPackageManifest)

    expect(viewable).toEqual([2, 6])
    expect([0, 2, 3, 4, 6, 7].map((stepNo) => nearestViewableStep(viewable, stepNo))).toEqual([2, 2, 6, 6, 6, 6])
    expect(nearestViewableStep([], 0)).toBeNull()
  })

  it('shows only the selected seat hidden information unless fully open', () => {
    const state = createInitialState(42, { playerCount: 2 })
    const frame = serializeState(state, { engineStack: new EngineStack() })
    const p1 = frameForPerspective(frame, 'p1')
    const p2 = frameForPerspective(frame, 'p2')
    const open = frameForPerspective(frame, 'open')

    expect(p1.players[0].occupationHand).toEqual(frame.players[0].occupationHand)
    expect(p1.players[1].occupationHand).toEqual(Array(7).fill('?'))
    expect(p2.players[0].occupationHand).toEqual(Array(7).fill('?'))
    expect(p2.players[1].occupationHand).toEqual(frame.players[1].occupationHand)
    expect(open.players.map((player) => player.occupationHand)).toEqual(
      frame.players.map((player) => player.occupationHand),
    )
  })

  it('shows command intents only to the acting seat or the open perspective', () => {
    const step = {
      stepNo: 1,
      roomVersion: 1,
      playerIndex: 1,
      commandType: 'draftSubmit',
      intent: { pick: { occCardId: 'A001' } },
      frameHash: 'a'.repeat(64),
      createdAt: 1,
    }

    expect(intentForPerspective(step, 'p1')).toBeUndefined()
    expect(intentForPerspective(step, 'p2')).toEqual(step.intent)
    expect(intentForPerspective(step, 'open')).toEqual(step.intent)
  })

  it('resolves archived custom art through the runtime API base', () => {
    expect(replayAssetUrl(
      '/replay-assets/abc',
      'https://example.test/agricola-api/',
    )).toBe('https://example.test/agricola-api/replay-assets/abc')
    expect(replayAssetUrl('https://cdn.example/art.webp', '/api')).toBe(
      'https://cdn.example/art.webp',
    )
  })
})
