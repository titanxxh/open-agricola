import { expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { choose, playImprovement } from './_helpers/card-play-lifecycle'
import { sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F082_VillageSchool'
const MARKET = 'B069_PottersMarket'
const PAY = 'B69-potters-market-anytime'
const HAND = ['A119_FirewoodCollector', 'A131_CraftTeacher', 'A088_HedgeKeeper']
const start = (hand = HAND, played: string[] = []) => {
  const session = mixedSession(5, (_, player) => {
    player.minorPlayed = [id, MARKET, ...played]
    player.occupationPlayed = []
    player.occupationHand = [...HAND]
    player.minorHand = ['__test_placeholder__']
    Object.assign(player.resources, { clay: 9, food: 20 })
  })
  Object.assign(session.state.players[0]!, { occupationHand: [...hand], minorHand: [] })
  return session
}
const offered = (session: GameSession) => sessionOptions(ok(session.takeAnytimeAction(0, PAY))).find(option => option.sourceCard === id)
const discard = (session: GameSession, card: string) => {
  const option = offered(session)
  expect(option).toBeDefined()
  return choose(session, choose(session, session.getState(), option!.value), `occ:${card}`)
}

it('is played for 1 stone and 1 reed with an occupation', () => {
  const session = mixedSession(5, (_, player) => {
    player.minorHand = [id]
    player.occupationPlayed = ['A131_CraftTeacher']
    Object.assign(player.resources, { stone: 1, reed: 1 })
  })
  const played = playImprovement(session, id)
  expect(played.state.players[0]!.minorPlayed).toContain(id)
  expect(goodsOf(played)).toMatchObject({ stone: 0, reed: 0 })
})

it('saves 1 building resource for 1 hand card once per turn and refreshes next turn', () => {
  const session = start()
  const paid = discard(session, HAND[0]!)
  expect(goodsOf(paid).clay).toBe(7)
  expect(paid.state.players[0]!.occupationHand).toEqual(HAND.slice(1))
  ok(session.takeAction(0, 'day-laborer'))
  expect(offered(session)).toBeUndefined()
  expect(goodsOf(session.getState()).clay).toBe(4)
  confirmTurns(session, session.getState())
  confirmTurns(session, ok(session.takeAction(1, 'forest')))
  expect(goodsOf(discard(session, HAND[1]!)).clay).toBe(2)
})

it.each([
  ['an empty hand', [], []],
  ['Lantern House', HAND, ['C035_LanternHouse']],
])('offers nothing with %s', (_, hand, played) => {
  const session = start(hand, played)
  expect(offered(session)).toBeUndefined()
  expect(goodsOf(session.getState()).clay).toBe(6)
})
