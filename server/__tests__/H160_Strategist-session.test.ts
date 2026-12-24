import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const CARD_ID = 'H160_Strategist'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8160,
    configure: state => {
      state.round = 8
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

const occupyRound = (state: GameState, playerIndex: number, ...rounds: number[]) => {
  const player = state.players[playerIndex]!
  for (const round of rounds) {
    state.actionSpaces.find(space => space.id === state.roundActionOrder[round - 1])!.takenBy
      .push({ playerId: player.id, workerId: player.workers[0]!.id })
  }
}

const endWorkPhase = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = setup((player, state) => {
    for (const seat of state.players) {
      seat.resources.food = 20
      markAllWorkersUsed(state, seat)
    }
    configure(player, state)
  })
  return autoAdvanceRoundEnd(session)
}

const cardGoods = (response: SessionResponse) => response.state.events
  .flatMap(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID ? [event.resources] : [])

describe('H160 Strategist', () => {
  it.each([[2, 5], [3, 6], [4, 7]])('positive: occupying round spaces %i and %i gives two grain and one food', (left, right) => {
    const response = endWorkPhase((player, state) => {
      player.occupationPlayed = [CARD_ID]
      occupyRound(state, 0, left, right)
    })
    expect(cardGoods(response)).toEqual([{ grain: 2, food: 1 }])
  })

  it('positive: two complete pairs still pay once', () => {
    const response = endWorkPhase((player, state) => {
      player.occupationPlayed = [CARD_ID]
      occupyRound(state, 0, 2, 5, 3, 6)
    })
    expect(cardGoods(response)).toEqual([{ grain: 2, food: 1 }])
  })

  it('negative: half pairs, a pair shared with the opponent and the card in hand give nothing', () => {
    expect(cardGoods(endWorkPhase((player, state) => {
      player.occupationPlayed = [CARD_ID]
      occupyRound(state, 0, 2, 3, 4)
    }))).toEqual([])
    expect(cardGoods(endWorkPhase((player, state) => {
      player.occupationPlayed = [CARD_ID]
      occupyRound(state, 0, 2)
      occupyRound(state, 1, 5)
    }))).toEqual([])
    expect(cardGoods(endWorkPhase((player, state) => {
      player.occupationHand = [CARD_ID]
      occupyRound(state, 0, 2, 5)
    }))).toEqual([])
  })
})
