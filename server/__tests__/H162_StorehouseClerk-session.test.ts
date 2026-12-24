import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const CARD_ID = 'H162_StorehouseClerk'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8162,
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

describe('H162 Storehouse Clerk', () => {
  it.each([
    { good: 'stone', threshold: 5 },
    { good: 'reed', threshold: 5 },
    { good: 'clay', threshold: 6 },
    { good: 'wood', threshold: 7 },
  ] as const)('positive: $threshold $good give one more, one fewer gives nothing', ({ good, threshold }) => {
    const enough = nextRound(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources[good] = threshold
    })
    expect(enough.state.round).toBe(3)
    expect(enough.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 0, reed: 0, stone: 0, [good]: threshold + 1 })

    const short = nextRound(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources[good] = threshold - 1
    })
    expect(short.state.players[0]!.resources[good]).toBe(threshold - 1)
  })

  it('positive: every type at its threshold pays out together', () => {
    const response = nextRound(player => {
      player.occupationPlayed = [CARD_ID]
      Object.assign(player.resources, { stone: 5, reed: 5, clay: 6, wood: 7 })
    })
    expect(response.state.players[0]!.resources).toMatchObject({ stone: 6, reed: 6, clay: 7, wood: 8 })
  })

  it('negative: the card in hand gives nothing', () => {
    const response = nextRound(player => {
      player.occupationHand = [CARD_ID]
      player.resources.stone = 5
    })
    expect(response.state.round).toBe(3)
    expect(response.state.players[0]!.resources.stone).toBe(5)
  })
})
