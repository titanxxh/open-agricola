import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed, setActiveWorkerCount, setNewbornCount } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const CARD_ID = 'H106_Cook'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const harvest = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8106,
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
        player.rooms = 4
        setActiveWorkerCount(player, 4)
        setNewbornCount(player, 0)
        markAllWorkersUsed(state, player)
        Object.assign(player.resources, { food: 6, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

describe('H106 Cook', () => {
  it('positive: four adults need only six food, two of them at two and two at one', () => {
    const response = autoAdvanceRoundEnd(harvest(player => { player.occupationPlayed = [CARD_ID] }))
    expect(response.state.round).toBe(5)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, begging: 0 })
    expect(response.state.players[1]!.resources.begging).toBe(2)
  })

  it('negative: with two adults the card saves nothing', () => {
    const response = autoAdvanceRoundEnd(harvest((player, state) => {
      player.occupationPlayed = [CARD_ID]
      for (const each of state.players) {
        setActiveWorkerCount(each, 2)
        markAllWorkersUsed(state, each)
        each.resources.food = 4
      }
    }))
    expect(response.state.round).toBe(5)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, begging: 0 })
    expect(response.state.players[1]!.resources).toMatchObject({ food: 0, begging: 0 })
  })
})
