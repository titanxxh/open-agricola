import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const CARD_ID = 'G105_Tarzan'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const harvest = (food: number, configure: (player: PlayerState, state: GameState) => void) => {
  const prompts: string[][] = []
  const session = createWorkSession({
    seed: 7105,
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
        player.pastures = []
        Object.assign(player.resources, { food: 10, grain: 0, sheep: 0, boar: 0, cattle: 0 })
        markAllWorkersUsed(state, player)
      }
      state.players[0]!.resources.food = food
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  const response = autoAdvanceRoundEnd(session, {
    onChoice: interaction => {
      const options = interaction.request.options ?? []
      prompts.push(options.map(option => option.labelKey ?? option.value))
      const cattle = options.find(option => JSON.stringify(option).includes('resources.cattle'))
      return cattle ? session.resolveChoice(interaction.playerIndex, cattle.value) : undefined
    },
  })
  return { response, prompts }
}

describe('G105 Tarzan', () => {
  it('positive: with six food after the breeding phase the owner takes an animal of choice', () => {
    const { response, prompts } = harvest(10, player => { player.occupationPlayed = [CARD_ID] })
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toEqual(['resources.sheep', 'resources.boar', 'resources.cattle'])
    expect(response.state.round).toBe(5)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 6, cattle: 1, sheep: 0, boar: 0 })
  })

  it('negative: five food after feeding, or the card in hand, gives no animal', () => {
    const short = harvest(9, player => { player.occupationPlayed = [CARD_ID] })
    expect(short.prompts).toEqual([])
    expect(short.response.state.players[0]!.resources).toMatchObject({ food: 5, sheep: 0, boar: 0, cattle: 0 })

    const inHand = harvest(10, player => { player.occupationHand = [CARD_ID] })
    expect(inHand.prompts).toEqual([])
    expect(inHand.response.state.players[0]!.resources).toMatchObject({ food: 6, cattle: 0 })
  })
})
