import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H047_AnimalPen'
const OCCUPATIONS = ['A100_Curator', 'A102_Grocer', 'A103_Portmonger', 'A104_WoodHarvester']
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8047,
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
  player.occupationPlayed = [...OCCUPATIONS]
  player.resources.wood = 2
  configure(player)
})

const minorOffered = (response: SessionResponse, cardId: string) => {
  const options = response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  return options.some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))
}

describe('H047 Animal Pen', () => {
  it('positive: played in round 6 it schedules food and pays it out when the first of those rounds starts', () => {
    const session = inRound(6)
    const played = playImprovement(session, CARD_ID, 'meeting-place')
    expect(played.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(played.state.players[0]!.resources).toMatchObject({ wood: 0 })
    expect(scheduled(played)).toEqual([7, 8, 9, 10, 11, 12, 13, 14].map(round => [round, { food: 2 }]))
    const before = played.state.players[0]!.resources.food

    const next = endRound(session)
    expect(next.state.round).toBe(7)
    expect(next.state.players[0]!.resources.food - before).toBe(2)
    expect(scheduled(next).map(([round]) => round)).toEqual([8, 9, 10, 11, 12, 13, 14])
  })

  it('positive: played in round 12 it only covers the remaining rounds', () => {
    const session = inRound(12)
    expect(scheduled(playImprovement(session, CARD_ID, 'meeting-place')).map(([round]) => round)).toEqual([13, 14])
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

  it('negative: three occupations do not meet the prerequisite', () => {
    const response = inRound(6, player => { player.occupationPlayed = OCCUPATIONS.slice(0, 3) }).takeAction(0, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
