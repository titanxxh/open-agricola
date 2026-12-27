import { afterEach, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { setActiveWorkerCount } from '../../shared/domain/player'
import { filterSerializedStateForPlayer, serializeSessionSnapshot } from '../../shared/session/serialization'
import { disposeCardSessions, field } from './_helpers/single-card-session'
import { restoreSession } from './_helpers/card-play-lifecycle'
import { seenBy } from './_helpers/viewer-payload'
import { commit, finishRound, goodsFrom, option, turn, wholeRound, type Answer } from './_helpers/whole-round'

const id = 'F118_ParquetSetter'
afterEach(disposeCardSessions)

const round = (goods: Partial<PlayerState['resources']>, configure?: (player: PlayerState, state: GameState) => void) =>
  wholeRound({ round: 5 }, (player, state) => {
    player.occupationPlayed = [id]
    player.pastures = []
    Object.assign(player.resources, goods)
    configure?.(player, state)
  })
const plow = commit({ tile: { row: 0, col: 4 } })

it('gives 1 wood for 1 space', () => {
  const session = round({})
  turn(session, 0, 'farmland', plow)
  expect(goodsFrom(finishRound(session), id)).toEqual([{ wood: 1 }])
})

it('gives 1 wood and 1 food for 2 or more spaces, also after a restore', () => {
  const session = round({ wood: 6 })
  turn(session, 0, 'farmland', plow)
  turn(session, 1, 'day-laborer')
  turn(session, 0, 'farm-expansion', commit({ stables: [{ row: 0, col: 2 }, { row: 0, col: 3 }] }))
  const restored = restoreSession(session)
  expect(goodsFrom(finishRound(restored), id)).toEqual([{ wood: 1, food: 1 }])
  restored.dispose()
})

it('stays silent when no space was used, in that round and the next', () => {
  const session = round({})
  finishRound(session)
  expect(goodsFrom(finishRound(session), id)).toEqual([])
})

it('ignores a stable built inside a pasture', () => {
  const session = round({ wood: 2 }, player => {
    player.pastures = [{ id: 'p', tiles: [{ row: 0, col: 4 }], animalType: null, animalCount: 0 }]
  })
  turn(session, 0, 'farm-expansion', commit({ stables: [{ row: 0, col: 4 }] }))
  expect(goodsFrom(finishRound(session), id)).toEqual([])
})

it('counts spaces used before the card is played in the same work phase', () => {
  const session = round({ food: 3 }, player => {
    player.occupationPlayed = []
    player.occupationHand = [id]
  })
  turn(session, 0, 'farmland', plow)
  turn(session, 1, 'day-laborer')
  turn(session, 0, 'lessons')
  expect(goodsFrom(finishRound(session), id)).toEqual([{ wood: 1 }])
})

it.each(['hand', 'played'])('nets out a stable returned before a space is used, from the start in %s', from => {
  const session = round({ food: 5 }, player => {
    if (from === 'played') player.occupationPlayed = [id]
    else Object.assign(player, { occupationPlayed: [], occupationHand: [id] })
    player.minorHand = ['E076_LumberPile']
    player.stableTiles = [{ row: 0, col: 2 }]
    setActiveWorkerCount(player, 3)
  })
  turn(session, 0, 'meeting-place', option('actions.improvement.name'), option('actions.selection.name'), commit({ positions: ['0-2'] }))
  expect(session.state.players[0]!.stableTiles).toEqual([])
  turn(session, 1, 'day-laborer')
  if (from === 'hand') turn(session, 0, 'lessons')
  else turn(session, 0, 'forest')
  turn(session, 1, 'grain-seeds')
  turn(session, 0, 'farmland', plow)
  expect(goodsFrom(finishRound(session), id)).toEqual([])
})

it('does not show the card in hand to the opponent', () => {
  const session = round({}, player => {
    player.occupationPlayed = []
    player.occupationHand = [id]
  })
  finishRound(session)
  expect(session.state.players[0]!.cardStates[id]).toBeDefined()
  expect(JSON.stringify(filterSerializedStateForPlayer(serializeSessionSnapshot(session.state, session).frame, [session.state.players[1]!.id]))).not.toContain(id)
})

it.each([true, false])('nets out a returned field, played from the start: %s', fromStart => {
  const session = round({ food: 5 }, player => {
    player.occupationPlayed = fromStart ? [id] : []
    if (!fromStart) player.occupationHand = [id]
    player.minorHand = ['F005_AbandonedWillow']
    player.fields = [field(0, 3)]
  })
  if (fromStart) turn(session, 0, 'farmland', plow)
  else turn(session, 0, 'lessons')
  turn(session, 1, 'day-laborer')
  if (fromStart) turn(session, 0, 'meeting-place', option('actions.improvement.name'), commit({ positions: ['0-3'] }))
  else turn(session, 0, 'farmland', plow)
  expect(session.state.players[0]!.fields).toHaveLength(fromStart ? 1 : 2)
  expect(goodsFrom(finishRound(session), id)).toEqual(fromStart ? [] : [{ wood: 1 }])
})

it('nets out a stable returned in the same work phase', () => {
  const session = round({}, player => {
    player.minorHand = ['E076_LumberPile']
    player.stableTiles = [{ row: 0, col: 2 }]
  })
  turn(session, 0, 'farmland', plow)
  turn(session, 1, 'day-laborer')
  turn(session, 0, 'meeting-place', option('actions.improvement.name'), option('actions.selection.name'), commit({ positions: ['0-2'] }))
  expect(session.state.players[0]!.stableTiles).toEqual([])
  expect(goodsFrom(finishRound(session), id)).toEqual([])
})

const MOONSHINE = 'B003_Moonshine'
const pass: Answer = ({ playerIndex }, session) => session.resolveChoice(playerIndex, 'pass')
const passedOn = (players: number) => {
  const session = wholeRound({ round: 5, players }, (_player, state) => {
    for (const seat of state.players) {
      seat.pastures = []
      seat.resources.food = 20
      seat.occupationPlayed = []
      seat.occupationHand = ['__test_placeholder__']
    }
    const giver = state.players[players - 2]!
    giver.occupationHand = [id]
    giver.minorHand = [MOONSHINE]
  })
  if (players === 3) turn(session, 0, 'day-laborer')
  turn(session, players - 2, 'meeting-place', option('actions.improvement.name'), pass)
  expect(session.state.players[players - 1]!.occupationHand).toContain(id)
  return session
}

it('counts from the new holder\'s own start when the card changes hands', () => {
  const session = passedOn(2)
  turn(session, 1, 'farmland', plow)
  turn(session, 0, 'day-laborer')
  turn(session, 1, 'lessons')
  expect(session.state.players[1]!.occupationPlayed).toEqual([id])
  expect(goodsFrom(finishRound(session), id)).toEqual([{ wood: 1 }])
})

it('does not credit the new holder with spaces the giver used', () => {
  const session = wholeRound({ round: 5 }, (player, state) => {
    for (const seat of state.players) {
      seat.pastures = []
      seat.resources.food = 20
      seat.occupationPlayed = []
    }
    player.occupationHand = [id]
    player.minorHand = [MOONSHINE]
    state.players[1]!.occupationHand = ['__test_placeholder__']
  })
  turn(session, 0, 'farmland', plow)
  turn(session, 1, 'day-laborer')
  turn(session, 0, 'meeting-place', option('actions.improvement.name'), pass)
  turn(session, 1, 'lessons')
  expect(session.state.players[1]!.occupationPlayed).toEqual([id])
  expect(goodsFrom(finishRound(session), id)).toEqual([])
})

it('never names the card to a third player after the pass', () => {
  const session = passedOn(3)
  expect(JSON.stringify(seenBy(session, 0))).not.toContain(id)
  expect(JSON.stringify(seenBy(session, 2))).toContain(id)
})
