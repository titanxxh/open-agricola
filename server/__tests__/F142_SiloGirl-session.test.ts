import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'F142_SiloGirl'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6142,
    configure: state => {
      state.round = 10
      revealRoundSpaces(state, 'house-redevelopment')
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

const renovate = (session: GameSession, actor: number, target: 'clay' | 'stone') => {
  let response = session.takeAction(actor, 'house-redevelopment')
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId === 'wait' && response.interaction.promptKey === 'ui.interactionChooseRenovationTarget') {
    response = session.resolveChoice(actor, target)
    expect(response.ok, response.error).toBe(true)
  }
  expect(response.state.players[actor]!.houseType).toBe(target)
  return response
}

const scheduled = (response: SessionResponse) => response.state.futureMeeples
  .filter(entry => entry.cardId === CARD_ID)
  .map(entry => [entry.round, entry.resources])
  .sort(([left], [right]) => Number(left) - Number(right))

describe('F142 Silo Girl', () => {
  it('positive: renovating to stone schedules grain on even and vegetables on odd remaining rounds', () => {
    const response = renovate(setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.houseType = 'clay'
      Object.assign(player.resources, { stone: 2, reed: 1 })
    }), 0, 'stone')
    expect(scheduled(response)).toEqual([
      [11, { vegetable: 1 }], [12, { grain: 1 }], [13, { vegetable: 1 }], [14, { grain: 1 }],
    ])
  })

  it('positive: played in a stone house it schedules at once and pays out next round', () => {
    const session = setup(player => {
      player.occupationHand = [CARD_ID]
      player.houseType = 'stone'
    })
    const played = playOccupation(session, CARD_ID)
    expect(scheduled(played).map(([round]) => round)).toEqual([11, 12, 13, 14])

    for (const player of session.state.players) markAllWorkersUsed(session.state, player)
    session.loadState(session.state)
    const next = autoAdvanceRoundEnd(session)
    expect(next.state.round).toBe(11)
    expect(next.state.players[0]!.resources).toMatchObject({ vegetable: 1, grain: 0 })
  })

  it('negative: a clay house schedules nothing, whether renovating to it or playing the card in it', () => {
    const renovated = renovate(setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.houseType = 'wood'
      Object.assign(player.resources, { clay: 2, reed: 1 })
    }), 0, 'clay')
    expect(scheduled(renovated)).toEqual([])

    const played = playOccupation(setup(player => {
      player.occupationHand = [CARD_ID]
      player.houseType = 'clay'
    }), CARD_ID)
    expect(played.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(scheduled(played)).toEqual([])
  })
})
