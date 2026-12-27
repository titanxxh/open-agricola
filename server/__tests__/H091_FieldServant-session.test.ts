import '../../shared/cards/register-all'
import { afterEach, expect, it } from 'vitest'
import { getLogicalFields } from '../../shared/cards/helpers/card-field'
import type { PlayerState } from '../../shared/contract/types'
import { restoreSession } from './_helpers/card-play-lifecycle'
import {
  accept, cardSession, disposeCardSessions, field, goodsOf, offersCard, ok, select, settle, skip,
} from './_helpers/single-card-session'
import { openRound } from './_helpers/whole-round'

const id = 'H091_FieldServant'
afterEach(disposeCardSessions)

const servant = (configure: (player: PlayerState) => void = () => {}) => {
  const session = cardSession({}, player => {
    player.occupationPlayed = [id]
    player.houseType = 'stone'
    player.resources.food = 3
    configure(player)
  })
  return { session, response: openRound(session) }
}

it('pays 2 food at the start of the round and plows a field that already holds 1 vegetable', () => {
  const { session, response } = servant()
  expect(offersCard(response, id)).toBe(true)
  const paid = accept(session, response)
  expect(goodsOf(paid).food).toBe(1)
  const plowed = select(session, paid, { tile: { row: 0, col: 1 } })
  expect(plowed.state.players[0]!.fields).toMatchObject([{ row: 0, col: 1, stacks: [{ kind: 'vegetable', remaining: 1 }] }])
  expect(goodsOf(plowed).vegetable).toBe(0)
  expect(plowed.state.events.some(event => event.type === 'farm.sown')).toBe(false)
  expect(offersCard(plowed, id)).toBe(false)
})

it('plants the new field only and survives a reload before the tile is chosen', () => {
  const { session, response } = servant(player => { player.fields = [field(0, 1), field(0, 2, 'grain', 3)] })
  const restored = restoreSession((accept(session, response), session))
  const plowed = settle(restored, ok(restored.commitSelectionChoice(0, { tile: { row: 1, col: 1 } })))
  expect(getLogicalFields(plowed.state.players[0]!).map(({ stacks }) => stacks.map(({ kind, remaining }) => [kind, remaining])))
    .toEqual([[], [['grain', 3]], [['vegetable', 1]]])
  restored.dispose()
})

it('keeps the food when the offer is declined', () => {
  const { session, response } = servant()
  const declined = skip(session, response)
  expect(goodsOf(declined).food).toBe(3)
  expect(declined.state.players[0]!.fields).toEqual([])
})

it.each<[string, (player: PlayerState) => void]>([
  ['in a clay house', player => { player.houseType = 'clay' }],
  ['with 1 food', player => { player.resources.food = 1 }],
  ['without a space to plow', player => {
    player.fields = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 1], [2, 2], [2, 3], [2, 4]].map(([row, col]) => field(row!, col!))
  }],
])('offers nothing %s', (_name, configure) => {
  const { response } = servant(configure)
  expect(offersCard(response, id)).toBe(false)
})

it('leaves fields plowed by other means empty', () => {
  const { session, response } = servant()
  skip(session, response)
  const opened = settle(session, ok(session.takeAction(0, 'farmland')))
  const plowed = select(session, opened, { tile: { row: 0, col: 1 } })
  expect(plowed.state.players[0]!.fields).toMatchObject([{ row: 0, col: 1, stacks: [] }])
})

it.each([[2, false], [3, true]])('counts the winter plow cost after its own fee with %i food', (food, plows) => {
  const session = cardSession({ round: 6 }, (player, state) => {
    player.occupationPlayed = [id]
    player.houseType = 'stone'
    player.resources.food = food
    state.enableThroughTheSeasons = true
    state.throughTheSeasons = { startSeason: 'autumn', currentSeason: 'autumn' }
  })
  const response = openRound(session)
  expect(response.state.throughTheSeasons!.currentSeason).toBe('winter')
  expect(offersCard(response, id)).toBe(plows)
  if (!plows) return expect(goodsOf(response).food).toBe(2)
  const plowed = select(session, accept(session, response), { tile: { row: 0, col: 1 } })
  expect(goodsOf(plowed).food).toBe(0)
  expect(plowed.state.players[0]!.fields).toHaveLength(1)
})
