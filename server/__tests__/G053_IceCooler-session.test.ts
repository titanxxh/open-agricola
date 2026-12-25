import { afterEach, expect, it } from 'vitest'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import type { SessionResponse } from '../game/authoritative-session'
import { cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

const bonus = (r: SessionResponse, id: string, seat = 0) =>
  r
    .scores![seat]!.categories.find(c => c.key === 'cardBonusVp')
    ?.entries?.find(e => e.type === 'bonus' && e.cardId === id)?.score ?? 0

it.each([true, false])('G053 opponent becomes stone %s', stone => {
  const s = cardSession({ round: 10 }, (player, state) => {
    player.minorPlayed = ['G053_IceCooler']
    state.currentPlayerIndex = 1
    state.players[1]!.houseType = stone ? 'clay' : 'wood'
    Object.assign(state.players[1]!.resources, { clay: 2, stone: 2, reed: 1 })
    revealRoundSpaces(state, 'house-redevelopment')
  })
  const r = ok(s.takeAction(1, 'house-redevelopment'))
  expect(r.state.players[1]!.houseType).toBe(stone ? 'stone' : 'clay')
  expect(!!r.state.players[0]!.cardStates['G053_IceCooler']?.flagged).toBe(stone)
  expect(bonus(r, 'G053_IceCooler', 1)).toBe(stone ? 2 : 0)
})
