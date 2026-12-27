import { expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { field, goodsOf, stock } from './_helpers/single-card-session'
import { commit, option, turn, type Answer } from './_helpers/whole-round'
import { setActiveWorkerCount } from '../../shared/domain/player'

const id = 'H101_ChurchWarden'
const BOATMAN = 'D103_CanalBoatman'
const SWAGMAN = 'A129_Swagman'
const TEA_TIME = 'E003_TeaTime'

it.each([[5, 4], [8, 3], [11, 2], [13, 1], [14, 0]])('round %i gives %i wood', (round, wood) => {
  const session = mixedSession(round, (_, p) => { p.occupationHand = [id] })
  expect(goodsOf(playOccupation(session, id)).wood).toBe(wood)
})

type Move = [space: string, ...answers: Answer[]]
const OWNER_SPACES = ['day-laborer', 'forest', 'clay-pit', 'vegetable-seeds']
const accept: Answer = ({ playerIndex, request }, session) =>
  session.resolveChoice(playerIndex, request.options!.find(entry => entry.value !== '__skip__')!.value)

const placeAll = (round: number, people: number, configure: (opponent: PlayerState) => void, moves: Move[]) => {
  const session = mixedSession(round, (state, owner, opponent) => {
    owner.occupationPlayed = [id]
    for (const quarry of ['western-quarry', 'eastern-quarry']) stock(state, quarry, { stone: 1 })
    for (const seat of [owner, opponent]) seat.resources.food = 30
    setActiveWorkerCount(owner, 4)
    setActiveWorkerCount(opponent, people)
    configure(opponent)
  })
  const ownerSpaces = [...OWNER_SPACES]
  for (const move of moves) {
    if (session.state.currentPlayerIndex === 0) turn(session, 0, ownerSpaces.shift()!)
    turn(session, 1, ...move)
  }
  return session
}
const scores = (session: ReturnType<typeof placeAll>) => {
  const response = session.getState()
  return [bonusScore(response, id, 0), bonusScore(response, id, 1)]
}
const five: Move[] = [['fishing'], ['reed-bank'], ['western-quarry'], ['eastern-quarry'], ['grain-seeds']]

it('scores the player who placed five people in round 14, once the game is over', () => {
  const session = placeAll(14, 5, () => undefined, five)
  expect(session.state.gameOver).toBe(true)
  expect(scores(session)).toEqual([0, 3])
})

it('does not score five people placed in round 13', () => {
  const session = placeAll(13, 5, () => undefined, five)
  expect(session.state.round).toBe(14)
  expect(session.state.events.filter(event => event.type === 'worker.placed' && event.round === 13
    && event.actorPlayerId === session.state.players[1]!.id)).toHaveLength(5)
  expect(scores(session)).toEqual([0, 0])
})

it('counts a person again after they return home and are placed again', () => {
  const session = placeAll(14, 4, opponent => {
    opponent.minorHand = [TEA_TIME]
    opponent.resources.grain = 1
    opponent.fields = [field(0, 1)]
  }, [
    ['grain-utilization', commit({ crops: [{ row: 0, col: 1, crop: 'grain' }] })],
    ['meeting-place', option('actions.improvement.name')],
    ['reed-bank'], ['western-quarry'], ['eastern-quarry'],
  ])
  expect(scores(session)).toEqual([0, 3])
})

it('does not count using a second space with the same person', () => {
  const session = placeAll(14, 4, opponent => {
    opponent.occupationPlayed = [SWAGMAN]
    opponent.resources.wood = 2
  }, [
    ['grain-seeds', accept, commit({ stables: [{ row: 0, col: 2 }] })],
    ['reed-bank'], ['western-quarry'], ['eastern-quarry'],
  ])
  expect(session.state.players[1]!.stableTiles).toHaveLength(1)
  expect(scores(session)).toEqual([0, 0])
})

it.each([[5, 3], [4, 0]])('counts the person on Canal Boatman with %i people: %i points', (people, points) => {
  const session = placeAll(14, people, opponent => { opponent.occupationPlayed = [BOATMAN] }, [
    ['fishing', accept, accept], ...five.slice(2, people),
  ])
  expect(session.state.players[1]!.workers.filter(worker => worker.isActive)).toHaveLength(people)
  expect(scores(session)).toEqual([0, points])
})
