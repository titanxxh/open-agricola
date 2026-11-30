import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation, sessionOptions } from './_helpers/card-regression-session'

const ENGINEER = 'CWM017_Engineer'
const FOOD_MINOR = 'A076_Cob'
const WOOD_OR_FOOD_MINOR = 'D080_BrickHammer'
const FIREPLACE = 'Major_Fireplace1'
const WELL = 'Major_Well'
const OCCUPATION = 'A098_StableArchitect'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(configure?: (state: GameState) => void) {
  const session = createWorkSession({ seed: 917, options: { playerCount: 2 }, configure: state => {
    state.round = 5
    const index = state.roundActionOrder.indexOf('major-improvement')
    const first = state.roundActionOrder[0]!
    state.roundActionOrder[0] = 'major-improvement'
    state.roundActionOrder[index] = first
    const player = state.players[0]!
    player.occupationPlayed = [ENGINEER]
    Object.assign(player.resources, { wood: 0, clay: 0, reed: 0, stone: 0, food: 0, grain: 0, vegetable: 0 })
    configure?.(state)
  } })
  sessions.push(session)
  return session
}

const engineerFood = (response: ReturnType<GameSession['takeAction']>) =>
  response.state.events
    .filter(event => event.type === 'resource.moved' && event.sourceCardId === ENGINEER)
    .map(event => event.type === 'resource.moved' ? event.resources.food ?? 0 : 0)

/** Enter the space and pick the improvement; a sole affordable purchase resolves without a menu. */
function chooseImprovement(session: GameSession, id: string) {
  let response = session.takeAction(0, 'major-improvement')
  expect(response.ok, response.error).toBe(true)
  if (sessionOptions(response).some(option => option.value === id)) {
    response = session.resolveChoice(0, id)
    expect(response.ok, response.error).toBe(true)
  }
  return response
}

describe('classic Engineer', () => {
  it('positive: the food arrives before the menu and pays for a food-cost minor', () => {
    const session = setup(state => { state.players[0]!.minorHand = [FOOD_MINOR] })
    const bought = chooseImprovement(session, FOOD_MINOR)
    expect(bought.state.players[0]!.minorPlayed).toContain(FOOD_MINOR)
    expect(bought.state.players[0]!.resources.food).toBe(0)
    expect(engineerFood(bought)).toEqual([1])
  })

  it('positive: the food can change how an alternative cost is paid', () => {
    const session = setup(state => {
      state.players[0]!.minorHand = [WOOD_OR_FOOD_MINOR]
      state.players[0]!.resources.wood = 1
    })
    const chosen = chooseImprovement(session, WOOD_OR_FOOD_MINOR)
    const payments = sessionOptions(chosen).filter(option => option.effectPreview?.kind === 'payment')
    expect(payments.map(option => option.effectPreview?.kind === 'payment' ? option.effectPreview.resourcesPaid : {}))
      .toEqual(expect.arrayContaining([expect.objectContaining({ wood: 1 }), expect.objectContaining({ food: 1 })]))
    const byFood = payments.find(option => option.effectPreview?.kind === 'payment'
      && (option.effectPreview.resourcesPaid.food ?? 0) === 1)!
    const paid = session.resolveChoice(0, byFood.value)
    expect(paid.ok, paid.error).toBe(true)
    expect(paid.state.players[0]!.minorPlayed).toContain(WOOD_OR_FOOD_MINOR)
    expect(paid.state.players[0]!.resources).toMatchObject({ wood: 1, food: 0 })
  })

  it('positive: an improvement with a printed stone cost gives 2 food in total', () => {
    const session = setup(state => { Object.assign(state.players[0]!.resources, { wood: 1, stone: 3 }) })
    const bought = chooseImprovement(session, WELL)
    expect(bought.state.players[0]!.improvements).toContain(WELL)
    expect(bought.state.players[0]!.resources).toMatchObject({ wood: 0, stone: 0, food: 2 })
    expect(engineerFood(bought)).toEqual([1, 1])
  })

  it('positive: an improvement without a printed stone cost gives 1 food', () => {
    const session = setup(state => { state.players[0]!.resources.clay = 2 })
    const bought = chooseImprovement(session, FIREPLACE)
    expect(bought.state.players[0]!.improvements).toContain(FIREPLACE)
    expect(bought.state.players[0]!.resources).toMatchObject({ clay: 0, food: 1 })
    expect(engineerFood(bought)).toEqual([1])
  })

  it('negative: nothing affordable blocks after the food, and undo restores the attempt', () => {
    const session = setup()
    const blocked = session.takeAction(0, 'major-improvement')
    expect(blocked.ok, blocked.error).toBe(true)
    expect(blocked.interaction.stateId === 'wait' && blocked.interaction.request.kind).toBe('engine-blocked')
    expect(blocked.state.players[0]!.resources.food).toBe(1)
    const undone = session.undoAction(0)
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.state.players[0]!.resources.food).toBe(0)
    expect(undone.state.actionSpaces.find(space => space.id === 'major-improvement')?.takenBy).toHaveLength(0)
  })

  it('negative: an opponent improvement and an occupation give no food', () => {
    const opponent = setup(state => {
      state.players[0]!.occupationPlayed = []
      state.players[1]!.occupationPlayed = [ENGINEER]
      state.players[0]!.resources.clay = 2
    })
    const bought = chooseImprovement(opponent, FIREPLACE)
    expect(bought.state.players[0]!.improvements).toContain(FIREPLACE)
    expect(bought.state.players[0]!.resources.food).toBe(0)
    expect(bought.state.players[1]!.resources.food).toBe(opponent.getState().state.players[1]!.resources.food)
    expect(engineerFood(bought)).toEqual([])

    // The second occupation on Lessons costs 1 food; Engineer must not fund it.
    const lessons = setup(state => {
      state.players[0]!.occupationHand = [OCCUPATION]
      state.players[0]!.resources.food = 1
    })
    const played = playOccupation(lessons, OCCUPATION)
    expect(played.ok, played.error).toBe(true)
    expect(played.state.players[0]!.occupationPlayed).toContain(OCCUPATION)
    expect(played.state.players[0]!.resources.food).toBe(0)
    expect(engineerFood(played)).toEqual([])
  })
})
