import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H012_AnimalYard'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8012,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const zones = (response: SessionResponse) => {
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'animal-reorg') {
    throw new Error(`expected animal reorganization: ${JSON.stringify(response.interaction)}`)
  }
  return response.interaction.request.zones
}

const assignment = (animalCounts: { sheep?: number; boar?: number }) => ({
  id: `card:${CARD_ID}`,
  zoneType: 'card' as const,
  cardId: CARD_ID,
  animalType: null,
  animalCount: (animalCounts.sheep ?? 0) + (animalCounts.boar ?? 0),
  animalCounts,
})

const collect = (played: boolean) => {
  const session = setup((player, state) => {
    if (played) player.minorPlayed = [CARD_ID]
    else player.minorHand = [CARD_ID]
    Object.assign(state.actionSpaces.find(space => space.id === 'sheep-market')!.resources, { sheep: 2, boar: 2 })
  })
  const response = session.takeAction(0, 'sheep-market')
  expect(response.ok, response.error).toBe(true)
  return { session, response }
}

describe('H012 Animal Yard', () => {
  it('positive: one occupation and two wood play it', () => {
    const response = playImprovement(setup(player => {
      player.minorHand = [CARD_ID]
      player.occupationPlayed = ['A100_Curator']
      player.resources.wood = 2
    }), CARD_ID, 'meeting-place')
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.wood).toBe(0)
  })

  it.each([
    { name: 'two of one type', counts: { sheep: 2 } },
    { name: 'two of different types', counts: { sheep: 1, boar: 1 } },
  ])('positive: it holds $name', ({ counts }) => {
    const { session, response } = collect(true)
    expect(zones(response).find(zone => zone.cardId === CARD_ID)).toMatchObject({ capacity: 2 })
    const kept = session.resolveChoice(0, 'confirm', { zones: [assignment(counts)] })
    expect(kept.ok, kept.error).toBe(true)
    expect(kept.state.players[0]!.resources).toMatchObject({ sheep: 0, boar: 0, ...counts })
  })

  it('negative: a third animal is rejected without changing anything, and two are accepted on retry', () => {
    const { session, response } = collect(true)
    const rejected = session.resolveChoice(0, 'confirm', { zones: [assignment({ sheep: 2, boar: 1 })] })
    expect(rejected.ok).toBe(false)
    expect(rejected.state.players[0]!.resources).toEqual(response.state.players[0]!.resources)
    expect(session.resolveChoice(0, 'confirm', { zones: [assignment({ sheep: 2 })] }).ok).toBe(true)
  })

  it('negative: the card in hand holds no animals', () => {
    expect(zones(collect(false).response).some(zone => zone.cardId === CARD_ID)).toBe(false)
  })
})
