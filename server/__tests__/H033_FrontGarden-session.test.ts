import { afterEach, expect, it } from 'vitest'
import type { SessionResponse } from '../game/authoritative-session'
import { cardSession, disposeCardSessions, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

const bonus = (r: SessionResponse, id: string, seat = 0) =>
  r
    .scores![seat]!.categories.find(c => c.key === 'cardBonusVp')
    ?.entries?.find(e => e.type === 'bonus' && e.cardId === id)?.score ?? 0

it.each([true, false])('H033 central forest %s', forest => {
  const id = 'H033_FrontGarden'
  const s = cardSession({ round: 6 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = [id]
    player.roomTiles = [
      { row: 1, col: 0 },
      { row: 2, col: 0 },
    ]
    if (forest) player.farmTerrain = [{ row: 1, col: 1, kind: 'forest' }]
  })
  const r = endRound(s)
  expect(bonus(r, id)).toBe(forest ? 3 : 4)
  expect(r.scores![0]!.categories.find(c => c.key === 'empty')!.quantity).toBe(forest ? 12 : 13)
})

it('H033 grants nothing when only distant spaces are empty', () => {
  const id = 'H033_FrontGarden'
  const session = cardSession({}, player => {
    player.minorPlayed = [id]
    player.pastures = []
    player.fields = [{ row: 0, col: 0, stacks: [] }, ...[0, 1, 2].map(row => ({ row, col: 1, stacks: [] }))]
  })
  expect(bonus(endRound(session), id)).toBe(0)
})
