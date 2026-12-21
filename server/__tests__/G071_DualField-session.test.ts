import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { getLogicalFields } from '../../shared/cards/helpers/card-field'

const CARD_ID = 'G071_DualField'
const ROW = -1
const COL_BASE = 7071
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7071,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        Object.assign(player.resources, { food: 0, grain: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const minorOffered = (response: SessionResponse, cardId: string) => {
  const options = response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  return options.some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))
}

const stacks = (response: SessionResponse) =>
  readCardExtraData<unknown[]>(response.state.players[0]!, CARD_ID, 'cardFieldStacks')

const sowSetup = () => setup((player, state) => {
  state.round = 3
  revealRoundSpaces(state, 'grain-utilization')
  player.minorPlayed = [CARD_ID]
  Object.assign(player.resources, { grain: 1, vegetable: 1 })
})

const enterSow = (session: GameSession) => {
  const response = session.takeAction(0, 'grain-utilization')
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select'
    || response.interaction.request.farm.farmType !== 'sow') {
    throw new Error(`expected sow interaction: ${JSON.stringify(response.interaction)}`)
  }
  return response
}

describe('G071 Dual Field', () => {
  it('positive: with two occupations it is played for free', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.occupationPlayed = ['A100_Curator', 'A102_Grocer']
    })
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
  })

  it('positive: grain and a vegetable are sown on its two slots, and it counts as one field', () => {
    const session = sowSetup()
    enterSow(session)
    const response = session.commitSelectionChoice(0, {
      crops: [
        { row: ROW, col: COL_BASE, crop: 'grain' },
        { row: ROW, col: COL_BASE + 1, crop: 'vegetable' },
      ],
    })

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 0, vegetable: 0 })
    expect(stacks(response)).toEqual([{ crop: 'grain', remaining: 3 }, { crop: 'vegetable', remaining: 2 }])
    const cardFields = session.withCtx(() => getLogicalFields(session.state.players[0]!))
      .filter(field => field.sourceCard === CARD_ID)
    expect(cardFields).toHaveLength(1)
  })

  it('negative: a non-crop good cannot be sown on it', () => {
    const session = setup((player, state) => {
      state.round = 3
      revealRoundSpaces(state, 'grain-utilization')
      player.minorPlayed = [CARD_ID]
      Object.assign(player.resources, { grain: 1, wood: 1 })
    })
    enterSow(session)
    const response = session.commitSelectionChoice(0, { crops: [{ row: ROW, col: COL_BASE, crop: 'wood' }] })

    expect(response.ok).toBe(false)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 1, wood: 1 })
  })

  it('negative: with one occupation the prerequisite rejects the card', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.occupationPlayed = ['A100_Curator']
    })
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
