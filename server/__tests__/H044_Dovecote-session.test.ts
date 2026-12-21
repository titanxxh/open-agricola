import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { confirmNext } from './_helpers/negative-rule-audit'

const CARD_ID = 'H044_Dovecote'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8044,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 20, stone: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const scheduled = (state: GameState) => state.futureMeeples
  .filter(entry => entry.cardId === CARD_ID)
  .map(entry => entry.round)

const inHand = (round: number) => setup((player, state) => {
  state.round = round
  player.minorHand = [CARD_ID]
  player.resources.stone = 2
})

describe('H044 Dovecote', () => {
  it('positive: played in round 3 it places one food on rounds 10 to 14, collected at the start of round 10', () => {
    const session = inHand(3)
    const response = playImprovement(session, CARD_ID, 'meeting-place')
    expect(response.state.players[0]!.resources.stone).toBe(0)
    expect(scheduled(response.state)).toEqual([10, 11, 12, 13, 14])

    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-next-player') {
      confirmNext(session, response)
    }
    const state = session.state
    state.round = 9
    for (const player of state.players) markAllWorkersUsed(state, player)
    session.loadState(state)
    const next = autoAdvanceRoundEnd(session)

    expect(next.state.round).toBe(10)
    expect(next.state.players[0]!.resources.food).toBe(next.state.players[1]!.resources.food + 1)
    expect(scheduled(next.state)).toEqual([11, 12, 13, 14])
  })

  it('positive: played in round 12 it places food only on rounds 13 and 14', () => {
    const response = playImprovement(inHand(12), CARD_ID, 'meeting-place')
    expect(scheduled(response.state)).toEqual([13, 14])
  })

  it('negative: played in round 14 no food is placed', () => {
    const response = playImprovement(inHand(14), CARD_ID, 'meeting-place')
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(scheduled(response.state)).toEqual([])
  })
})
