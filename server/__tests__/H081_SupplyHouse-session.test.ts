import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const CARD_ID = 'H081_SupplyHouse'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8081,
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

const nextRound = (configure: (player: PlayerState) => void) => autoAdvanceRoundEnd(setup((player, state) => {
  state.round = 2
  for (const seat of state.players) markAllWorkersUsed(state, seat)
  configure(player)
}))

describe('H081 Supply House', () => {
  it.each([
    { food: 0, good: 'wood' }, { food: 1, good: 'wood' },
    { food: 2, good: 'clay' }, { food: 3, good: 'clay' },
    { food: 4, good: 'reed' }, { food: 5, good: 'reed' },
    { food: 6, good: 'stone' }, { food: 9, good: 'stone' },
  ])('positive: $food food before the round gives one $good', ({ food, good }) => {
    const response = nextRound(player => {
      player.minorPlayed = [CARD_ID]
      player.resources.food = food
    })
    expect(response.state.round).toBe(3)
    expect(response.state.players[0]!.resources)
      .toMatchObject({ wood: 0, clay: 0, reed: 0, stone: 0, food, [good]: 1 })
    expect(response.state.players[1]!.resources).toMatchObject({ wood: 0, clay: 0, reed: 0, stone: 0 })
  })

  it('negative: the card in hand gives nothing', () => {
    const response = nextRound(player => { player.minorHand = [CARD_ID] })
    expect(response.state.round).toBe(3)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 0, reed: 0, stone: 0 })
  })
})
