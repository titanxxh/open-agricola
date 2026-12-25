import { afterEach, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { playOccupation } from './_helpers/card-regression-session'
import type { SessionResponse } from '../game/authoritative-session'
import { cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

const bonus = (r: SessionResponse, id: string, seat = 0) =>
  r
    .scores![seat]!.categories.find(c => c.key === 'cardBonusVp')
    ?.entries?.find(e => e.type === 'bonus' && e.cardId === id)?.score ?? 0
function special(st: GameState, seat: number, present: boolean) {
  const p = st.players[seat]!
  p.fields = [0, 1, 2, 3].map(n => ({ row: Math.floor(n / 2), col: 1 + (n % 2), stacks: [] }))
  p.occupationPlayed = ['B085_FarmHand']
  if (present) p.cardStates = { B085_FarmHand: { extraData: { position: { row: 0, col: 1 } } } }
}

it.each([true, false])('G136 shared score special stable %s', present => {
  const id = 'G136_StableArtificer'
  const s = cardSession({ round: 8 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    special(state, 1, present)
    state.players[1]!.stableTiles = [0, 1, 2].map(row => ({ row, col: 4 }))
    player.occupationHand = [id]
  })
  const r = ok(playOccupation(s, id))
  expect(r.state.players[0]!.resources.wood).toBe(3)
  expect(bonus(r, id, 1)).toBe(present ? 3 : 0)
  expect(bonus(r, id)).toBe(0)
})

it.each([
  [1, 4],
  [5, 4],
  [6, 3],
  [9, 2],
  [11, 2],
  [12, 1],
  [13, 1],
  [14, 0],
] as const)('G136 round %i grants %i wood for complete rounds remaining', (round, wood) => {
  const id = 'G136_StableArtificer'
  const session = cardSession({ round }, player => {
    player.occupationHand = [id]
  })
  const response = ok(playOccupation(session, id))
  expect(response.state.players[0]!.occupationPlayed).toContain(id)
  expect(response.state.players[0]!.resources.wood).toBe(wood)
})
