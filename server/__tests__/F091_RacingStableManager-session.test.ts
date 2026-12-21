import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'F091_RacingStableManager'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6091,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        Object.assign(player.resources, { food: 3, wood: 2, clay: 0, reed: 0, stone: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const buildStable = (session: GameSession) => {
  const response = session.takeAction(0, 'farm-expansion')
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select'
    || response.interaction.request.farm.farmType !== 'stable') throw new Error(`expected stable selection: ${JSON.stringify(response.interaction)}`)
  return session.commitSelectionChoice(0, { stables: [{ row: 2, col: 4 }] })
}

const offersCard = (response: SessionResponse) => response.interaction.stateId === 'wait'
  && (response.interaction.sourceCard === CARD_ID
    || (response.interaction.request.options ?? []).some(option => option.sourceCard === CARD_ID || option.value === CARD_ID))

describe('F091 Racing Stable Manager', () => {
  it('positive: after building a stable the owner can plow one field for one food', () => {
    const session = setup(player => { player.occupationPlayed = [CARD_ID] })
    let response = buildStable(session)
    expect(response.ok, response.error).toBe(true)
    expect(offersCard(response)).toBe(true)
    const plow = response.interaction.stateId === 'wait'
      ? response.interaction.request.options?.find(option => option.value !== '__skip__') : undefined
    response = session.resolveChoice(0, plow!.value)
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select' } })
    response = session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } })

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.stableTiles).toHaveLength(1)
    expect(response.state.players[0]!.fields).toHaveLength(1)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 2, wood: 0 })
  })

  it('negative: declining keeps the food and plows nothing', () => {
    const session = setup(player => { player.occupationPlayed = [CARD_ID] })
    const offer = buildStable(session)
    expect(offersCard(offer)).toBe(true)
    const response = session.resolveChoice(0, '__skip__')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fields).toHaveLength(0)
    expect(response.state.players[0]!.resources.food).toBe(3)
  })

  it('negative: without food, or with the card in hand, no plow is offered', () => {
    const broke = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.food = 0
    })
    const noFood = buildStable(broke)
    expect(noFood.ok, noFood.error).toBe(true)
    expect(offersCard(noFood)).toBe(false)
    expect(noFood.state.players[0]!.fields).toHaveLength(0)

    const inHand = buildStable(setup(player => { player.occupationHand = [CARD_ID] }))
    expect(inHand.ok, inHand.error).toBe(true)
    expect(offersCard(inHand)).toBe(false)
    expect(inHand.state.players[0]!.resources.food).toBe(3)
  })
})
