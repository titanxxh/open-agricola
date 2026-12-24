import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'F064_FestivalHall'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6064,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const harvest = (configure: (player: PlayerState, state: GameState) => void) => setup((player, state) => {
  state.round = 4
  configure(player, state)
  for (const seat of state.players) {
    seat.resources.food = 10
    markAllWorkersUsed(state, seat)
  }
})

const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.options ?? [] : []

const offersCard = (response: SessionResponse) => options(response).some(option => option.sourceCard === CARD_ID)

const GRAIN_FIELDS = [2, 3].map(col => ({ row: 0, col, stacks: [{ kind: 'grain' as const, remaining: 2 }] }))

describe('F064 Festival Hall', () => {
  it.each(['wood', 'clay', 'reed', 'stone'] as const)('positive: after the field phase one grain becomes two food and one %s', material => {
    const session = harvest(player => {
      player.minorPlayed = [CARD_ID]
      player.fields = GRAIN_FIELDS.map(field => ({ ...field, stacks: field.stacks.map(stack => ({ ...stack })) }))
    })
    const offer = session.performRoundEnd()
    expect(offersCard(offer)).toBe(true)
    const option = options(offer).find(entry => entry.effectPreview?.resourcesGained?.[material] === 1)
    const response = session.resolveChoice(0, option!.value)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 1, food: 8, [material]: 1 })
    expect(offersCard(response)).toBe(false)
  })

  it('negative: declining keeps the grain', () => {
    const session = harvest(player => {
      player.minorPlayed = [CARD_ID]
      player.resources.grain = 1
    })
    expect(offersCard(session.performRoundEnd())).toBe(true)
    const response = session.resolveChoice(0, '__skip__')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 1, food: 6, wood: 0, clay: 0, reed: 0, stone: 0 })
  })

  it('negative: without grain, or with the card in hand, nothing is offered', () => {
    expect(offersCard(harvest(player => { player.minorPlayed = [CARD_ID] }).performRoundEnd())).toBe(false)
    expect(offersCard(harvest(player => {
      player.minorHand = [CARD_ID]
      player.resources.grain = 1
    }).performRoundEnd())).toBe(false)
  })
})
