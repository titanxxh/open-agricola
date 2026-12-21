import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const harvest = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6038,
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
        markAllWorkersUsed(state, player)
        Object.assign(player.resources, { food: 10, grain: 0, vegetable: 0, wood: 0, stone: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const CARD_ID = 'F038_OpenGate'

const prompts: string[] = []
const runHarvest = (session: GameSession, answer: '__skip__' | 'accept') => autoAdvanceRoundEnd(session, {
  onChoice: (interaction, current) => {
    prompts.push(`${interaction.spaceId}:${interaction.sourceCard ?? ''}`)
    expect(interaction.spaceId).toBe('__stage:onStartHarvestFeedingPhase')
    const option = interaction.request.options?.find(entry => !entry.disabled && (answer === '__skip__'
      ? entry.value === '__skip__' || entry.value === '__pass__'
      : entry.value !== '__skip__' && entry.value !== '__pass__'))
    expect(option, JSON.stringify(interaction)).toBeDefined()
    return current.resolveChoice(interaction.playerIndex, option!.value)
  },
})
const bonus = (response: SessionResponse) => response.scores?.[0]?.categories.find(category => category.key === 'cardBonusVp')
  ?.entries.find(entry => entry.type === 'bonus' && entry.cardId === CARD_ID)?.score ?? 0

describe('F038 Open Gate', () => {
  afterEach(() => { prompts.length = 0 })

  it('positive: at the start of feeding returns one sheep for one bonus point', () => {
    const session = harvest(player => {
      player.minorPlayed = [CARD_ID]
      player.resources.sheep = 1
      player.houseAnimals = { '1-0': 'sheep' }
    })
    const response = runHarvest(session, 'accept')

    expect(response.state.round).toBe(5)
    expect(prompts.length).toBeGreaterThan(0)
    expect(response.state.players[0]!.resources.sheep).toBe(0)
    expect(bonus(response)).toBe(1)
    expect(response.state.events.some(event => event.type === 'resource.paid' && event.sourceCardId === CARD_ID)).toBe(true)
  })

  it('negative: the player can decline and keeps the sheep', () => {
    const session = harvest(player => {
      player.minorPlayed = [CARD_ID]
      player.resources.sheep = 1
      player.houseAnimals = { '1-0': 'sheep' }
    })
    const response = runHarvest(session, '__skip__')

    expect(response.state.round).toBe(5)
    expect(prompts.length).toBeGreaterThan(0)
    expect(bonus(response)).toBe(0)
  })

  it('negative: without a sheep there is no prompt and no point', () => {
    const session = harvest(player => {
      player.minorPlayed = [CARD_ID]
    })
    const response = runHarvest(session, 'accept')

    expect(response.state.round).toBe(5)
    expect(prompts).toEqual([])
    expect(bonus(response)).toBe(0)
  })
})
