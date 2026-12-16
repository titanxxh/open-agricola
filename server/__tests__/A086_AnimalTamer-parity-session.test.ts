import { describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { revealRoundSpaces } from './_helpers/session-fixtures'

import '../../shared/cards/A/A086_AnimalTamer'
import '../../shared/cards/C/C134_CowPrince'

const CARD_ID = 'A086_AnimalTamer'
const COW_PRINCE_ID = 'C134_CowPrince'

const setup = ({
  played = true,
  sheep = 0,
  boar = 0,
}: {
  played?: boolean
  sheep?: number
  boar?: number
} = {}) => {
  const session = new GameSession(86, undefined, { playerCount: 2 })
  const state = session.getState().state
  stabilizeRandomHands(state.players)
  state.currentPlayerIndex = 0
  state.round = 5
  const player = state.players[0]!
  setWorkersAtHome(state, player, 2)
  player.occupationHand = played ? ['__test_placeholder__'] : [CARD_ID]
  player.occupationPlayed = played ? [CARD_ID] : []
  player.resources = { ...player.resources, wood: 0, grain: 0, sheep, boar, cattle: 0 }
  player.pastures = []
  player.stableTiles = []
  player.houseAnimals = Object.fromEntries(player.roomTiles.slice(0, sheep).map(tile => [`${tile.row}-${tile.col}`, sheep > 0 ? 'sheep' : null]));
  state.actionSpaces.find((space) => space.id === 'sheep-market')!.resources.sheep = 0
  state.actionSpaces.find((space) => space.id === 'pig-market')!.resources.boar = 0
  session.loadState(state)
  return session
}

const chooseGain = (session: GameSession, response: SessionResponse, resource: 'wood' | 'grain') => {
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait') return response
  const option = response.interaction.request.options?.find((candidate) =>
    JSON.stringify(candidate.effectPreview).includes(`"${resource}":1`)
  )
  expect(option).toBeDefined()
  return session.resolveChoice(0, option!.value)
}

const animalReorg = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'animal-reorg') {
    throw new Error('expected animal reorganization')
  }
  return response
}

describe('A086 Animal Tamer parity', () => {
  it('A086 S1: playing Animal Tamer can grant one wood', () => {
    const session = setup({ played: false })

    const response = chooseGain(session, session.takeAction(0, 'lessons'), 'wood')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, grain: 0 })
  })

  it('A086 S2: playing Animal Tamer can grant one grain', () => {
    const session = setup({ played: false })

    const response = chooseGain(session, session.takeAction(0, 'lessons'), 'grain')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, grain: 1 })
  })

  it('A086 S3: the two-room house stores two sheep', () => {
    const session = setup()
    session.state.actionSpaces.find((space) => space.id === 'sheep-market')!.resources.sheep = 2
    const pending = animalReorg(session.takeAction(0, 'sheep-market'))
    const house = pending.interaction.request.zones.find((zone) => zone.zoneType === 'house')
    expect(house?.capacity).toBe(1)

    const response = session.resolveChoice(0, 'confirm', [
      { id: 'house:1-0', zoneType: 'house', animalType: 'sheep', animalCount: 1 },
      { id: 'house:2-0', zoneType: 'house', animalType: 'sheep', animalCount: 1 },
    ] as unknown as Record<string, unknown>)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.sheep).toBe(2)
    expect(Object.values(response.state.players[0]!.houseAnimals).length).toBe(2)
  })

  it('A086 S4: without Animal Tamer the house holds only one animal total', () => {
    const session = setup({ played: false })
    session.state.players[0]!.occupationHand = ['__test_placeholder__']
    session.state.actionSpaces.find((space) => space.id === 'sheep-market')!.resources.sheep = 2
    session.loadState(session.state)
    animalReorg(session.takeAction(0, 'sheep-market'))

    const response = session.resolveChoice(0, 'confirm', [
      { id: 'house:2-0', zoneType: 'house', animalType: 'sheep', animalCount: 1 },
    ] as unknown as Record<string, unknown>)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.sheep).toBe(1)
    expect(Object.values(response.state.players[0]!.houseAnimals).length).toBe(1)
  })

  it('A086 S5: duplicate assignments to the same room are rejected atomically', () => {
    const session = setup({ sheep: 1 })
    session.state.actionSpaces.find((space) => space.id === 'pig-market')!.resources.boar = 1
    revealRoundSpaces(session.state, 'pig-market')
    session.loadState(session.state)
    const pending = animalReorg(session.takeAction(0, 'pig-market'))
    const before = JSON.stringify({ state: pending.state, interaction: pending.interaction })

    const response = session.resolveChoice(0, 'confirm', [
      { id: 'house:1-0', zoneType: 'house', animalType: 'sheep', animalCount: 1 },
      { id: 'house:1-0', zoneType: 'house', animalType: 'boar', animalCount: 1 },
    ] as unknown as Record<string, unknown>)

    expect(response.ok).toBe(false)
    expect(response.error).toBe('log.reorganizeFail')
    expect(JSON.stringify({ state: response.state, interaction: response.interaction })).toBe(before)
    expect(response.interaction.stateId === 'wait' ? response.interaction.request.kind : undefined)
      .toBe('animal-reorg')
    expect(response.state.players[0]!.resources).toMatchObject({ sheep: 1, boar: 1 })
    expect((Object.values(response.state.players[0]!.houseAnimals)[0] ?? null)).toBe('sheep')
    expect(Object.values(response.state.players[0]!.houseAnimals).length).toBe(1)

    const retry = session.resolveChoice(0, 'confirm', [
      { id: 'house:1-0', zoneType: 'house', animalType: 'sheep', animalCount: 1 },
    ] as unknown as Record<string, unknown>)
    expect(retry.ok, retry.error).toBe(true)
    expect(retry.state.players[0]!.resources).toMatchObject({ sheep: 1, boar: 0 })
  })

  it('A086 S6: two cattle in two rooms score two Cow Prince bonus points', () => {
    const session = setup()
    session.state.round = 14
    session.state.players[0]!.occupationPlayed.push(COW_PRINCE_ID)
    session.state.actionSpaces.find((space) => space.id === 'cattle-market')!.resources.cattle = 2
    session.loadState(session.state)
    animalReorg(session.takeAction(0, 'cattle-market'))

    const response = session.resolveChoice(0, 'confirm', [
      { id: 'house:1-0', zoneType: 'house', animalType: 'cattle', animalCount: 1 },
      { id: 'house:2-0', zoneType: 'house', animalType: 'cattle', animalCount: 1 },
    ] as unknown as Record<string, unknown>)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]).toMatchObject({ houseAnimals: { '1-0': 'cattle', '2-0': 'cattle' } })
    expect(response.scores[0]!.categories.find((category) => category.key === 'cardBonusVp')?.entries)
      .toContainEqual(expect.objectContaining({ cardId: COW_PRINCE_ID, score: 2 }))
  })

  it.each([
    { tiles: 1, cattle: 3, expected: 1 },
    { tiles: 2, cattle: 2, expected: 2 },
    { tiles: 3, cattle: 1, expected: 1 },
    { tiles: 2, cattle: 0, expected: 0 },
  ])('Cow Prince scores $expected cattle-holding farm spaces for $tiles pasture tiles and $cattle cattle', ({ tiles, cattle, expected }) => {
    const session = setup()
    const player = session.state.players[0]!
    player.occupationPlayed.push(COW_PRINCE_ID)
    player.pastures = [{
      id: 'cow-prince-pasture',
      size: tiles,
      tiles: Array.from({ length: tiles }, (_, col) => ({ row: 1, col })),
      stables: 0,
      animalType: cattle > 0 ? 'cattle' : null,
      animalCount: cattle,
    }]
    player.resources.cattle = cattle
    session.loadState(session.state)

    const entries = session.getState().scores[0]!.categories
      .find((category) => category.key === 'cardBonusVp')?.entries ?? []
    const score = entries.find((entry) => entry.type === 'bonus' && entry.cardId === COW_PRINCE_ID)?.score ?? 0

    expect(score).toBe(expected)
  })
})
