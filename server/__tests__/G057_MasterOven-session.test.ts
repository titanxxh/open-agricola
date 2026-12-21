import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G057_MasterOven'
const OCCUPATIONS = ['A100_Curator', 'A102_Grocer', 'A103_Portmonger', 'A104_WoodHarvester']
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7057,
    configure: state => {
      state.availableMajorImprovements = []
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, clay: 0, stone: 0, grain: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []

const minorOffered = (response: SessionResponse, cardId: string) =>
  options(response).some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))

const inHand = (occupations: number) => setup(player => {
  player.minorHand = [CARD_ID]
  player.occupationPlayed = OCCUPATIONS.slice(0, occupations)
  Object.assign(player.resources, { clay: 2, stone: 2, grain: 3 })
})

describe('G057 Master Oven', () => {
  it('positive: with four occupations it is played and may immediately bake up to two grain at five food each', () => {
    const session = inHand(4)
    let response = playImprovement(session, CARD_ID, 'meeting-place')
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, stone: 0 })

    expect(options(response).some(option => option.value === '__skip__')).toBe(true)
    const accept = options(response).find(option => option.value !== '__skip__')
    response = session.resolveChoice(0, accept!.value)
    expect(response.ok, response.error).toBe(true)
    expect(options(response).map(option => option.value)).not.toContain(`count-${CARD_ID}-3`)
    response = session.resolveChoice(0, `count-${CARD_ID}-2`)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 1, food: 10 })
  })

  it('positive: a later Grain Utilization bakes with it', () => {
    const session = setup((player, state) => {
      player.minorPlayed = [CARD_ID]
      player.resources.grain = 1
      state.round = 3
      revealRoundSpaces(state, 'grain-utilization')
    })
    const response = session.takeAction(0, 'grain-utilization')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 0, food: 5 })
  })

  it('negative: with three occupations the prerequisite rejects the card', () => {
    const session = inHand(3)
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 2, stone: 2, grain: 3, food: 0 })
  })
})
