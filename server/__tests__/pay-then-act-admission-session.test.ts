import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { SeasonId } from '../../shared/seasons/types'
import { emptyResources } from '../../shared/session/state-bootstrap'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import '../../shared/cards/A/A090_PlowDriver'
import '../../shared/cards/A/A091_ShiftingCultivator'
import '../../shared/cards/D/D090_PlowMaker'

const sessions: GameSession[] = []
afterEach(() => { sessions.splice(0).forEach((session) => session.dispose()) })

const seasonSession = (cardId: string, food: number, season: SeasonId, endOfRound: boolean): GameSession => {
  const session = createWorkSession({
    options: { playerCount: 2, enableThroughTheSeasons: true },
    configure: (state) => {
      state.throughTheSeasons = { startSeason: season, currentSeason: season }
      state.players.forEach((player) => {
        player.resources = { ...emptyResources }
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        if (endOfRound) markAllWorkersUsed(state, player)
      })
      const owner = state.players[0]!
      owner.occupationPlayed = [cardId]
      owner.houseType = 'stone'
      owner.resources.food = food
    },
  })
  sessions.push(session)
  return session
}

const cardOption = (response: SessionResponse, cardId: string) =>
  response.interaction.stateId === 'wait' && response.interaction.sourceCard === cardId
    ? response.interaction.request.options?.find((option) => option.value !== '__skip__')
    : undefined

describe('a paid plow counts the winter price before it is offered', () => {
  it.each([
    ['A091_ShiftingCultivator', 'forest', 3],
    ['D090_PlowMaker', 'farmland', 1],
    ['A090_PlowDriver', undefined, 1],
  ] as const)('%s needs one food more than its fee in winter', (cardId, space, fee) => {
    for (const [food, offered] of [[fee, false], [fee + 1, true]] as const) {
      const session = seasonSession(cardId, food, space ? 'winter' : 'autumn', space === undefined)
      let response = space ? session.takeAction(0, space) : session.performRoundEnd()
      expect(response.ok, response.error).toBe(true)
      expect(response.state.throughTheSeasons?.currentSeason).toBe('winter')
      const option = cardOption(response, cardId)
      expect(option !== undefined).toBe(offered)
      expect(response.state.players[0]!.resources.food).toBe(food)
      if (!option) continue

      response = session.resolveChoice(0, option.value)
      expect(response.interaction).toMatchObject({ stateId: 'wait', sourceCard: cardId, request: { kind: 'farm-select' } })
      response = session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } })
      expect(response.ok, response.error).toBe(true)
      expect(response.state.players[0]!.resources.food).toBe(0)
      expect(response.state.players[0]!.fields).toContainEqual({ row: 0, col: 1, stacks: [] })
    }
  })
})
