import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const CARD_ID = 'F157_Powerhouse'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const nextRound = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6157,
    configure: state => {
      state.round = 2
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        markAllWorkersUsed(state, player)
        Object.assign(player.resources, { food: 10, stone: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return autoAdvanceRoundEnd(session, {
    onChoice: interaction => { throw new Error(`unexpected prompt: ${JSON.stringify(interaction)}`) },
  })
}

const cardFood = (response: SessionResponse) => response.state.events
  .filter(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)
  .reduce((total, event) => total + (event.type === 'resource.moved' ? event.resources.food ?? 0 : 0), 0)

describe('F157 Powerhouse', () => {
  it.each([
    { stone: 3, food: 1 },
    { stone: 4, food: 1 },
    { stone: 5, food: 2 },
    { stone: 8, food: 2 },
  ])('positive: $stone stone give $food food at the start of the work phase', ({ stone, food }) => {
    const response = nextRound(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.stone = stone
    })
    expect(response.state.round).toBe(3)
    expect(response.state.roundPhase).toBe('work')
    expect(cardFood(response)).toBe(food)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 10 + food, stone })
  })

  it('negative: two stone, or the card in hand, give nothing', () => {
    const few = nextRound(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.stone = 2
    })
    expect(few.state.round).toBe(3)
    expect(cardFood(few)).toBe(0)
    expect(few.state.players[0]!.resources.food).toBe(10)

    const inHand = nextRound(player => {
      player.occupationHand = [CARD_ID]
      player.resources.stone = 5
    })
    expect(cardFood(inHand)).toBe(0)
    expect(inHand.state.players[0]!.resources.food).toBe(10)
  })
})
