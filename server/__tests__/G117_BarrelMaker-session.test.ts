import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const CARD_ID = 'G117_BarrelMaker'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const harvest = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7117,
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
        Object.assign(player.resources, { food: 10, wood: 0, grain: 0, sheep: 0, boar: 0, cattle: 0 })
        markAllWorkersUsed(state, player)
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return autoAdvanceRoundEnd(session)
}

describe('G117 Barrel Maker', () => {
  it('positive: with seven wood at the start of the harvest the owner gets one wood and two food', () => {
    const response = harvest(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.wood = 7
    })
    expect(response.state.round).toBe(5)
    expect(response.state.players[0]!.resources.wood).toBe(8)
    expect(response.state.players[0]!.resources.food).toBe(10 + 2 - 4)
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(true)
  })

  it('negative: six wood, or the card in hand, gives nothing', () => {
    const six = harvest(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.wood = 6
    })
    expect(six.state.players[0]!.resources.wood).toBe(6)
    expect(six.state.players[0]!.resources.food).toBe(10 - 4)

    const inHand = harvest(player => {
      player.occupationHand = [CARD_ID]
      player.resources.wood = 7
    })
    expect(inHand.state.players[0]!.resources.wood).toBe(7)
    expect(inHand.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(false)
  })
})
