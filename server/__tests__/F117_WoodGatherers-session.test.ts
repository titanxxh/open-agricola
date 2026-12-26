import { afterEach, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { disposeCardSessions } from './_helpers/single-card-session'
import { commit, finishRound, goodsFrom, option, turn, wholeRound } from './_helpers/whole-round'

const id = 'F117_WoodGatherers'
afterEach(disposeCardSessions)

const round = (goods: Partial<PlayerState['resources']>, configure?: (player: PlayerState, state: GameState) => void) =>
  wholeRound({ round: 5 }, (player, state) => {
    player.occupationPlayed = [id]
    player.pastures = []
    Object.assign(player.resources, goods)
    configure?.(player, state)
  })
const room = [option('actions.construct.name'), commit({ rooms: [{ row: 0, col: 0 }] })]

it('pays 2 wood when a room costs 5 wood', () => {
  const session = round({ wood: 5, reed: 2 })
  turn(session, 0, 'farm-expansion', ...room)
  expect(goodsFrom(session.getState(), id)).toEqual([])
  const response = finishRound(session)
  expect(goodsFrom(response, id)).toEqual([{ wood: 2 }])
  expect(response.state.players[0]!.resources.wood).toBe(2)
})

it('adds a stable and an improvement together', () => {
  const session = round({ wood: 4 }, player => { player.minorHand = ['H076_Sawhorse'] })
  turn(session, 0, 'farm-expansion', commit({ stables: [{ row: 0, col: 2 }] }))
  turn(session, 1, 'day-laborer')
  turn(session, 0, 'meeting-place', option('actions.improvement.name'))
  expect(session.state.players[0]!.minorPlayed).toEqual(['H076_Sawhorse'])
  expect(goodsFrom(finishRound(session), id)).toEqual([{ wood: 2 }])
})

it.each([[1, 2], [0, 3]])('does nothing after %i stables for less than 4 wood', (count, wood) => {
  const session = round({ wood })
  if (count) turn(session, 0, 'farm-expansion', commit({ stables: [{ row: 0, col: 2 }] }))
  expect(goodsFrom(finishRound(session), id)).toEqual([])
})

it('ignores wood spent on a card effect and by another player', () => {
  const session = round({ wood: 5 }, (player, state) => {
    player.minorPlayed = ['B042_ForestInn']
    state.players[1]!.pastures = []
    Object.assign(state.players[1]!.resources, { wood: 5, reed: 2 })
  })
  turn(session, 0, 'B042_ForestInn')
  turn(session, 1, 'farm-expansion', ...room)
  expect(goodsFrom(finishRound(session), id).filter(goods => goods.wood === 2)).toEqual([])
})

it('counts wood spent before the card is played in the same work phase, once', () => {
  const session = round({ wood: 5, reed: 2, food: 3 }, player => {
    player.occupationPlayed = []
    player.occupationHand = [id]
  })
  turn(session, 0, 'farm-expansion', ...room)
  turn(session, 1, 'day-laborer')
  turn(session, 0, 'lessons')
  expect(session.state.players[0]!.occupationPlayed).toContain(id)
  const response = finishRound(session)
  expect(goodsFrom(response, id)).toEqual([{ wood: 2 }])
})

it('starts from zero in the next round', () => {
  const session = round({ wood: 5, reed: 2 })
  turn(session, 0, 'farm-expansion', ...room)
  finishRound(session)
  expect(goodsFrom(finishRound(session), id)).toHaveLength(1)
})
