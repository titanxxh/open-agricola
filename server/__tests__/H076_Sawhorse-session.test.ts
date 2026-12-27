import { expect, it, onTestFinished } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, ok, type SingleCardSetup } from './_helpers/single-card-session'
import { commit, finishRound, option, turn, wholeRound, type Answer } from './_helpers/whole-round'

const id = 'H076_Sawhorse'
const OVERHAUL = 'C001_Overhaul'
const MINI_PASTURE = 'B002_MiniPasture'

const edges = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']
const twoPastures = [...edges, 'H-0-2', 'H-1-2', 'V-0-3']
const fence = (...built: string[]) => commit({ edges: built, palisadeEdges: [] })
const improvement = option('actions.improvement.name')
const choose = (value: string): Answer => ({ playerIndex }, session) => session.resolveChoice(playerIndex, value)

const fencingRound = (configure: (player: PlayerState, opponent: PlayerState) => void, setup: SingleCardSetup = {}) => {
  const session = wholeRound({ round: 8, reveal: ['fencing'], ...setup }, (player, state) => {
    for (const seat of state.players) {
      seat.resources.food = 20
      seat.pastures = []
    }
    configure(player, state.players[1]!)
  })
  onTestFinished(() => session.dispose())
  return session
}

it.each([0, 1, 2, 3, 4])('prices four fences after %i earlier sets of four, leaving out an opponent\'s', batches => {
  const session = fencingRound((player, opponent) => {
    player.minorPlayed = [id]
    player.resources.wood = 4
    player.cardStates[id] = { extraData: { fencesPlaced: 4 * batches } }
    opponent.minorHand = [MINI_PASTURE]
  })
  turn(session, 0, 'day-laborer')
  turn(session, 1, 'meeting-place', improvement, fence(...edges))
  expect(session.state.players[1]!.fenceSegments).toHaveLength(4)
  expect(goodsOf(turn(session, 0, 'fencing', fence(...edges))).wood).toBe([1, 1, 2, 1, 0][batches])
})

it('counts the fences placed while it was in hand, razed ones included', () => {
  const session = fencingRound(player => {
    player.occupationPlayed = ['A132_Publican', 'A129_Swagman']
    player.minorHand = [id, OVERHAUL]
    player.resources.wood = 20
  })
  turn(session, 0, 'fencing', fence(...edges))
  expect(goodsOf(session.getState()).wood).toBe(16)
  turn(session, 1, 'day-laborer')
  turn(session, 0, 'meeting-place', improvement, choose(OVERHAUL), fence(...twoPastures))
  expect(goodsOf(session.getState()).wood).toBe(15)
  finishRound(session)
  turn(session, 0, 'meeting-place', improvement)
  expect(session.state.players[0]!.minorPlayed).toContain(id)
  expect(session.state.players[0]!.fenceSegments).toHaveLength(7)
  turn(session, 1, 'day-laborer')
  const before = goodsOf(session.getState()).wood
  expect(goodsOf(turn(session, 0, 'fencing', fence('V-1-1', 'V-1-3', 'H-2-1', 'H-2-2'))).wood).toBe(before - 2)
})

it('starts from the fences on the farm when they were placed before it entered a hand', () => {
  const session = fencingRound(player => {
    player.minorPlayed = [id]
    player.resources.wood = 3
    player.fenceSegments = edges.map(edge => ({ type: 'fence', edge }))
    player.pastures = [{ id: 'p', tiles: [{ row: 0, col: 1 }], animalCount: 0, animalType: null }]
  })
  expect(goodsOf(turn(session, 0, 'fencing', fence('H-0-2', 'H-1-2', 'V-0-3'))).wood).toBe(1)
})

it.each([false, true])('only the next stable is free, used %s', used => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    p.resources.wood = 4
    if (used) p.cardStates[id] = { flagged: true }
  })
  ok(session.takeAction(0, 'farm-expansion'))
  const r = ok(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 1 }, { row: 0, col: 2 }] }))
  expect(goodsOf(r).wood).toBe(used ? 0 : 2)
  expect(r.state.players[0]!.cardStates[id]?.flagged).toBe(true)
})
