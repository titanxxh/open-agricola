import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { playImprovement } from './_helpers/card-play-lifecycle'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const harvest = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6050,
    configure: state => {
      state.round = 4
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        markAllWorkersUsed(state, player)
        Object.assign(player.resources, { food: 10, grain: 0, vegetable: 0, wood: 0, stone: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const CARD_ID = 'F050_BreakfastOutdoors'

const runHarvest = (session: GameSession) => autoAdvanceRoundEnd(session, {
  onChoice: interaction => { throw new Error(`unexpected prompt: ${JSON.stringify(interaction)}`) },
})
const cardGains = (response: SessionResponse) => response.state.events.filter(event =>
  event.type === 'resource.moved' && event.sourceCardId === CARD_ID)

describe('F050 Breakfast Outdoors', () => {
  it('positive: gives one food at the start of the feeding phase without asking', () => {
    const session = harvest(player => {
      player.minorPlayed = [CARD_ID]
      player.resources.food = 3
    })
    const response = runHarvest(session)

    expect(response.state.round).toBe(5)
    expect(cardGains(response)).toHaveLength(1)
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(response.state.players[0]!.resources.begging ?? 0).toBe(0)
  })

  it('negative: in hand it gives nothing and the player begs for the missing food', () => {
    const session = harvest(player => {
      player.minorHand = [CARD_ID]
      player.resources.food = 3
    })
    const response = runHarvest(session)

    expect(response.state.round).toBe(5)
    expect(cardGains(response)).toHaveLength(0)
    expect(response.state.players[0]!.resources.begging).toBe(1)
  })

  it('positive: can be played with two grain instead of a vegetable', () => {
    const session = createWorkSession({
      seed: 6051,
      configure: state => {
        for (const player of state.players) {
          player.minorHand = ['__test_placeholder__']
          player.occupationHand = ['__test_placeholder__']
        }
        const player = state.players[0]!
        player.minorHand = [CARD_ID]
        Object.assign(player.resources, { grain: 2, vegetable: 0 })
      },
    })
    sessions.push(session)
    const response = playImprovement(session, CARD_ID, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 0, vegetable: 0 })
  })
})
