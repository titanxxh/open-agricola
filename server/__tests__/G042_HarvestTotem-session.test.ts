import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playImprovement, playOccupation } from './_helpers/card-play-lifecycle'
import { resolveTriggerIfPresent } from './_helpers/trigger-select'

const CARD_ID = 'G042_HarvestTotem'
const OCCUPATION_ID = 'B121_Geologist'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (state: GameState, owner: PlayerState) => void) => {
  const session = createWorkSession({
    seed: 7042,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        Object.assign(player.resources, { food: 2, wood: 0, grain: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state, state.players[0]!)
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

describe('G042 Harvest Totem', () => {
  it('positive: with a grain field it is played for one wood', () => {
    const session = setup((_state, owner) => {
      owner.minorHand = [CARD_ID]
      owner.resources.wood = 1
      owner.fields = [{ row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 3 }] }]
    })
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.wood).toBe(0)
  })

  it('positive: each time after the owner plays an occupation, the owner gets one wild boar', () => {
    const session = setup((_state, owner) => {
      owner.minorPlayed = [CARD_ID]
      owner.occupationHand = [OCCUPATION_ID]
    })
    const response = resolveTriggerIfPresent(session, playOccupation(session, OCCUPATION_ID), CARD_ID)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(OCCUPATION_ID)
    expect(response.state.players[0]!.resources.boar).toBe(1)
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(true)
  })

  it('negative: another player playing an occupation gives the owner nothing', () => {
    const session = setup((state, owner) => {
      owner.minorPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
      state.players[1]!.occupationHand = [OCCUPATION_ID]
    })
    const response = playOccupation(session, OCCUPATION_ID, 1)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[1]!.occupationPlayed).toContain(OCCUPATION_ID)
    expect(response.state.players.map(player => player.resources.boar)).toEqual([0, 0])
  })

  it('negative: without a grain field the prerequisite rejects the card', () => {
    const session = setup((_state, owner) => {
      owner.minorHand = [CARD_ID]
      owner.resources.wood = 1
      owner.fields = [{ row: 0, col: 2, stacks: [{ kind: 'vegetable', remaining: 2 }] }]
    })
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
