import '../../shared/cards/register-all'
import { afterEach, expect, it } from 'vitest'
import { getBoardMarkers } from '../../shared/cards/helpers/card-state'
import { getAvailableStableSupplyCount } from '../../shared/domain/supply-tokens'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { collectCardStatePresentation } from '../../shared/cards/card-state-presentation'
import { restoreSession } from './_helpers/card-play-lifecycle'
import {
  accept, cardSession, disposeCardSessions, goodsOf, nextTurn, offers, offersCard, pick, skip, stock, use,
} from './_helpers/single-card-session'

const id = 'H042_BeachHuts'
afterEach(disposeCardSessions)

const huts = (stables: number, configure: (player: PlayerState, state: GameState) => void = () => {}) => cardSession({}, (player, state) => {
  player.minorPlayed = [id]
  if (stables) player.cardStates[id] = { extraData: { boardMarkers: between(stables) } }
  stock(state, 'fishing', { food: 2 })
  stock(state, 'reed-bank', { reed: 1 })
  configure(player, state)
})
const between = (stable: number) => [{ anchor: { kind: 'betweenSpaces', spaceIds: ['fishing', 'reed-bank'] }, resources: { stable } }]
const markers = (state: GameState, seat = 0) => getBoardMarkers(state.players[seat]!, id)

it.each(['fishing', 'reed-bank'])('places a free stable from the supply between the spaces when %s is used', spaceId => {
  const session = huts(0)
  const opened = use(session, spaceId)
  expect(offers(opened)).toHaveLength(2)
  const placed = accept(session, opened)
  expect(markers(placed.state)).toEqual(between(1))
  expect(session.withCtx(() => getAvailableStableSupplyCount(session.state, session.state.players[0]!))).toBe(3)
  expect(goodsOf(placed)).toMatchObject(spaceId === 'fishing' ? { food: 2, reed: 0, wood: 0 } : { food: 0, reed: 1, wood: 0 })
  expect(placed.state.players[0]!.stableTiles).toEqual([])
})

it('gives 1 food and 1 reed per stable instead, on top of the space, after a reload', () => {
  const session = restoreSession(huts(3))
  const paid = pick(session, use(session, 'fishing'), { gained: { food: 3, reed: 3 } })
  expect(goodsOf(paid)).toMatchObject({ food: 5, reed: 3 })
  expect(markers(paid.state)).toEqual(between(3))
  session.dispose()
})

it('adds to the stables already there', () => {
  const session = huts(1)
  expect(markers(accept(session, use(session, 'reed-bank')).state)).toEqual(between(2))
})

it('can be declined', () => {
  const session = huts(2)
  const declined = skip(session, use(session, 'fishing'))
  expect(goodsOf(declined)).toMatchObject({ food: 2, reed: 0 })
  expect(markers(declined.state)).toEqual(between(2))
})

it('offers only the goods when the stable supply is empty', () => {
  const session = huts(4)
  const opened = use(session, 'fishing')
  expect(offers(opened).map(({ gained }) => gained)).toEqual([expect.objectContaining({ food: 4, reed: 4 }), undefined])
})

it('offers nothing with no stable left and none between the spaces', () => {
  const session = huts(0, player => { player.supplyTokensConsumed = { stable: 4 } })
  const used = use(session, 'fishing')
  expect(offersCard(used, id)).toBe(false)
  expect(goodsOf(used).food).toBe(2)
})

it('ignores other spaces and other players', () => {
  const session = huts(2)
  const mine = use(session, 'day-laborer')
  expect(offersCard(mine, id)).toBe(false)
  const theirs = nextTurn(session, mine, 'fishing')
  expect(offersCard(theirs, id)).toBe(false)
  expect(goodsOf(theirs, 1)).toMatchObject({ food: 2, reed: 0 })
})

it('publishes the stables as a marker between the two spaces', () => {
  const session = huts(2)
  expect(session.withCtx(() => collectCardStatePresentation(session.state.players[0]!))[id]?.boardMarkers).toEqual(between(2))
})
