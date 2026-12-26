import { afterEach, expect, it } from 'vitest'
import { bonusPointsOn, cardSession, disposeCardSessions, goodsOf, nextTurn, ok, playMinor, settle, use } from './_helpers/single-card-session'
import type { PlayerState } from '../../shared/contract/types'

const id = 'H040_PilgrimageSite'
afterEach(disposeCardSessions)

const inHand = (configure: (player: PlayerState) => void) => cardSession({}, player => {
  player.minorHand = [id]
  configure(player)
})
const settleBought = (session: ReturnType<typeof inHand>) => settle(session, playMinor(session, id))
const played = (grain: number, guestGrain: number) => cardSession({}, (player, state) => {
  player.minorPlayed = [id]
  player.resources.grain = grain
  state.players[1]!.resources.grain = guestGrain
})

it('takes the grain from the other player and opens on the next turn', () => {
  const session = cardSession({}, (player, state) => {
    player.minorHand = [id]
    player.improvements = ['Major_Fireplace1', 'Major_Joinery']
    state.availableMajorImprovements = state.availableMajorImprovements.filter(card => !player.improvements.includes(card))
    state.players[1]!.resources.grain = 1
  })
  const bought = settle(session, playMinor(session, id))
  const used = nextTurn(session, bought, id)
  expect(goodsOf(used).grain).toBe(1)
  expect(goodsOf(used, 1)).toMatchObject({ grain: 0, vegetable: 1, stone: 1 })
  expect(bonusPointsOn(used, id, 1)).toBe(1)
  expect(bonusPointsOn(used, id)).toBe(0)
})

it('makes the owner pay the general supply', () => {
  const session = played(1, 0)
  const response = use(session, id)
  expect(goodsOf(response)).toMatchObject({ grain: 0, vegetable: 1, stone: 1 })
  expect(goodsOf(response, 1)).toMatchObject({ grain: 0, vegetable: 0 })
  expect(bonusPointsOn(response, id)).toBe(1)
})

it('is closed to anyone without grain', () => {
  const session = played(0, 0)
  expect(session.takeAction(0, id).ok).toBe(false)
  ok(session.resolveChoice(use(session, 'forest').state.currentPlayerIndex === 0 ? 1 : 0, 'confirm'))
  expect(session.takeAction(1, id).ok).toBe(false)
})

it('counts printed points on improvements only', () => {
  const offered = (configure: (player: PlayerState) => void) =>
    settleBought(inHand(configure)).state.players[0]!.minorPlayed.includes(id)
  expect(offered(player => { player.improvements = ['Major_Joinery', 'Major_Fireplace1'] })).toBe(true)
  expect(offered(player => { player.improvements = ['Major_Joinery'] })).toBe(false)
  expect(offered(player => {
    player.improvements = ['Major_Joinery']
    player.cardStates = { A039_Chapel: { counters: { bonusVp: 6 } } }
  })).toBe(false)
})
