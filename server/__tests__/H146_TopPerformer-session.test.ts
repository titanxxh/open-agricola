import '../../shared/cards/register-all'
import { afterEach, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import {
  accept, cardSession, disposeCardSessions, goodsOf, offers, offersCard, ok, settle, skip, stock, waiting,
} from './_helpers/single-card-session'
import { openRound } from './_helpers/whole-round'

const id = 'H146_TopPerformer'
afterEach(disposeCardSessions)

const performer = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = cardSession({}, (player, state) => {
    player.occupationPlayed = [id]
    configure(player, state)
  })
  return { session, response: openRound(session) }
}
const workersOn = (state: GameState, spaceId: string) =>
  state.actionSpaces.find(space => space.id === spaceId)!.takenBy.map(({ playerId }) => state.players.findIndex(({ id: owner }) => owner === playerId))

it('places a person on the fullest building resource space before the work phase and leaves the turn order alone', () => {
  const { response } = performer((_player, state) => stock(state, 'clay-pit', { clay: 7 }))
  expect(workersOn(response.state, 'clay-pit')).toEqual([0])
  expect(goodsOf(response).clay).toBe(8)
  const placed = response.state.events.findIndex(event => event.type === 'worker.placed' && event.spaceId === 'clay-pit')
  expect(placed).toBeGreaterThan(-1)
  expect(response.state.events.findIndex(event => event.type === 'work.started' && event.round === response.state.round)).toBeGreaterThan(placed)
  expect(response.state.currentPlayerIndex).toBe(response.state.players.findIndex(player => player.startPlayer))
})

it('lets the player choose between tied spaces and cannot be declined', () => {
  const { session, response } = performer((_player, state) => {
    stock(state, 'forest', { wood: 3 })
    stock(state, 'clay-pit', { clay: 5 })
  })
  expect(waiting(response).sourceCard).toBe(id)
  expect(offers(response).map(({ value }) => value).sort()).toEqual(['clay-pit', 'forest'])
  expect(session.resolveChoice(0, '__skip__').ok).toBe(false)
  const placed = settle(session, ok(session.resolveChoice(0, 'forest')))
  expect(goodsOf(placed)).toMatchObject({ wood: 6, clay: 0 })
})

it('looks for the fullest space again after the start player used it with Nightworker', () => {
  const session = cardSession({}, (player, state) => {
    player.occupationPlayed = ['C125_Nightworker']
    player.resources.clay = 1
    player.resources.reed = 1
    player.resources.stone = 1
    state.players[1]!.occupationPlayed = [id]
    stock(state, 'forest', { wood: 9 })
    stock(state, 'clay-pit', { clay: 5 })
  })
  const opened = openRound(session)
  expect(offersCard(opened, 'C125_Nightworker')).toBe(true)
  let placed = accept(session, opened)
  if (placed.interaction.stateId === 'wait' && placed.interaction.request.options?.some(({ value }) => value === 'forest'))
    placed = settle(session, ok(session.resolveChoice(0, 'forest')))
  expect(workersOn(placed.state, 'forest')).toEqual([0])
  expect(workersOn(placed.state, 'clay-pit')).toEqual([1])
  expect(goodsOf(placed, 1).clay).toBe(6)
})

it('goes to the fullest space when the start player declines Nightworker', () => {
  const session = cardSession({}, (player, state) => {
    player.occupationPlayed = ['C125_Nightworker']
    state.players[1]!.occupationPlayed = [id]
    stock(state, 'forest', { wood: 9 })
  })
  const placed = skip(session, openRound(session))
  expect(workersOn(placed.state, 'forest')).toEqual([1])
})

it('ignores food and animals', () => {
  const { response } = performer((_player, state) => {
    stock(state, 'fishing', { food: 12 })
    stock(state, 'reed-bank', { reed: 6 })
  })
  expect(workersOn(response.state, 'reed-bank')).toEqual([0])
  expect(workersOn(response.state, 'fishing')).toEqual([])
})

it('does nothing for a player without the card', () => {
  const { response } = performer((player, state) => {
    player.occupationPlayed = []
    stock(state, 'forest', { wood: 9 })
  })
  expect(workersOn(response.state, 'forest')).toEqual([])
})

it('asks nothing when no person is left to place', () => {
  const { response } = performer((player, state) => {
    player.workers = player.workers.map(worker => ({ ...worker, isActive: false }))
    stock(state, 'forest', { wood: 9 })
  })
  expect(workersOn(response.state, 'forest')).toEqual([])
  expect(offersCard(response, id)).toBe(false)
})
