import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G044_Potatoes'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7044,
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

const scheduled = (response: SessionResponse) => response.state.futureMeeples
  .filter(entry => entry.cardId === CARD_ID)
  .map(entry => [entry.round, entry.resources])
  .sort(([left], [right]) => Number(left) - Number(right))

const endRound = (session: GameSession) => {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  return autoAdvanceRoundEnd(session)
}

const inRound = (round: number, configure: (player: PlayerState) => void = () => {}) => setup((player, state) => {
  state.round = round
  player.minorHand = [CARD_ID]
  player.fields = [{ row: 0, col: 3, stacks: [] }, { row: 0, col: 4, stacks: [] }]
  configure(player)
})

const minorOffered = (response: SessionResponse, cardId: string) => {
  const options = response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  return options.some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))
}

describe('G044 Potatoes', () => {
  it('positive: played in round 6 it schedules food and pays it out when the first of those rounds starts', () => {
    const session = inRound(6)
    const played = playImprovement(session, CARD_ID, 'meeting-place')
    expect(played.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(scheduled(played)).toEqual([7, 8, 9].map(round => [round, { food: 1 }]))
    const before = played.state.players[0]!.resources.food

    const next = endRound(session)
    expect(next.state.round).toBe(7)
    expect(next.state.players[0]!.resources.food - before).toBe(1)
    expect(scheduled(next).map(([round]) => round)).toEqual([8, 9])
  })

  it('positive: played in round 13 it only covers the remaining rounds', () => {
    const session = inRound(13)
    expect(scheduled(playImprovement(session, CARD_ID, 'meeting-place')).map(([round]) => round)).toEqual([14])
  })

  it('negative: the card in hand schedules nothing, and nothing goes to the opponent', () => {
    const session = inRound(6)
    const next = endRound(session)
    expect(next.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(scheduled(next)).toEqual([])

    const owned = inRound(6)
    playImprovement(owned, CARD_ID, 'meeting-place')
    const before = owned.state.players[1]!.resources.food
    expect(endRound(owned).state.players[1]!.resources.food).toBe(before)
  })

  it('negative: one field tile and a card field do not meet the prerequisite', () => {
    const response = inRound(6, player => { player.fields = [{ row: 0, col: 3, stacks: [] }]; player.minorPlayed = ['G071_DualField'] }).takeAction(0, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
