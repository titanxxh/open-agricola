import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { confirmNext } from './_helpers/negative-rule-audit'

const CARD_ID = 'G074_Sapling'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7074,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 20, wood: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const scheduled = (state: GameState) => state.futureMeeples
  .filter(entry => entry.cardId === CARD_ID)
  .map(entry => ({ round: entry.round, playerId: entry.playerId, resources: entry.resources }))

const inHand = (round: number) => setup((player, state) => {
  state.round = round
  player.minorHand = [CARD_ID]
  player.resources.wood = 2
})

describe('G074 Sapling', () => {
  it('positive: played in round 2 it places six wood on round 7, collected at the start of that round', () => {
    const session = inHand(2)
    const response = playImprovement(session, CARD_ID, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.wood).toBe(0)
    expect(scheduled(response.state)).toEqual([{ round: 7, playerId: response.state.players[0]!.id, resources: { wood: 6 } }])

    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-next-player') {
      confirmNext(session, response)
    }
    const state = session.state
    state.round = 6
    for (const player of state.players) markAllWorkersUsed(state, player)
    session.loadState(state)
    const next = autoAdvanceRoundEnd(session)

    expect(next.state.round).toBe(7)
    expect(next.state.players[0]!.resources.wood).toBe(6)
    expect(next.state.players[1]!.resources.wood).toBe(0)
    expect(scheduled(next.state)).toEqual([])
  })

  it('negative: played in round 10 the target round does not exist, so no wood is placed', () => {
    const session = inHand(10)
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.wood).toBe(0)
    expect(scheduled(response.state)).toEqual([])
  })
})
