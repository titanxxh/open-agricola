import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, InteractionRequest, ResourceKey } from '../../shared/contract/types'
import { BASIC_CONVERSION_SOURCE_ID } from '../../shared/cards/basic-conversion'
import { createMoorHarvestSession, createWorkSession, forkSession, startHarvestRoundEnd } from './_helpers/session-fixtures'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { rehydrateState } from '../../shared/session/serialization'
import '../../shared/cards/A/A105_BarrowPusher'
import '../../shared/cards/E/E053_BoarSpear'

const OCCUPATION = 'A105_BarrowPusher'
const sessions: GameSession[] = []
const track = (session: GameSession) => {
  sessions.push(session)
  return session
}

afterEach(() => {
  while (sessions.length) sessions.pop()!.dispose()
})

const workSession = (resources: Partial<Record<ResourceKey, number>>, {
  playerCount = 2, moor = false, configure,
}: { playerCount?: number; moor?: boolean; configure?: (state: GameState) => void } = {}) => track(createWorkSession({
  seed: 42,
  options: { playerCount, enableFarmersOfTheMoor: moor, allowIncompleteFarmersOfTheMoorMinorDeal: moor },
  configure: (state) => {
    state.round = 8
    for (const space of state.actionSpaces) space.takenBy = []
    state.currentPlayerIndex = 0
    for (const player of state.players) {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
      player.improvements = []
      player.minorPlayed = []
      player.occupationPlayed = []
      player.cardStates = {}
    }
    const player = state.players[0]!
    player.occupationHand = [OCCUPATION]
    player.resources = { ...player.resources, food: 0, grain: 0, vegetable: 0, wood: 0, sheep: 0, boar: 0, cattle: 0, ...resources }
    configure?.(state)
  },
}))

const choiceOf = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') {
    throw new Error(`Expected an exchange choice: ${JSON.stringify(response.interaction)}`)
  }
  return response.interaction.request.options
}

const basicOptions = (response: SessionResponse) => choiceOf(response).filter(option => option.sourceCard === BASIC_CONVERSION_SOURCE_ID)

const basicOption = (response: SessionResponse, resource: ResourceKey) => {
  const option = basicOptions(response).find(entry => (entry.effectPreview?.resourcesPaid?.[resource] ?? 0) > 0)
  if (!option) throw new Error(`Missing basic ${resource} conversion: ${JSON.stringify(response.interaction)}`)
  return option
}

const exchangeOne = (session: GameSession, resource: ResourceKey) => {
  const option = basicOption(session.takeAnytimeAction(0, 'exchange'), resource)
  const index = option.value.split(':')[1]
  const response = session.resolveChoice(0, `bulk:${index}=1`)
  expect(response.ok, response.error).toBe(true)
  expect(response.interaction.stateId).toBe('idle')
  return response
}

const playOccupation = (session: GameSession, spaceId: string) => {
  let response = session.takeAction(0, spaceId)
  expect(response.ok, response.error).toBe(true)
  for (let guard = 0; guard < 4 && response.interaction.stateId === 'wait'; guard++) {
    const request = response.interaction.request
    const option = request.kind === 'choice' ? request.options.find(entry => entry.value === OCCUPATION) : undefined
    if (option) response = session.resolveChoice(0, option.value)
    else if (request.kind === 'occupation-hand' || request.kind === 'card-select') {
      response = session.commitSelectionChoice(0, { cardIds: [OCCUPATION] })
    } else break
    expect(response.ok, response.error).toBe(true)
  }
  return response
}

const anytimeIds = (response: SessionResponse) => response.interaction.anytimeActions.map(action => action.id)

describe('basic conversions in every anytime exchange window', () => {
  it('converts one grain so a two-food Lessons space opens and the occupation is paid', () => {
    const session = workSession({ food: 1, grain: 4 }, { playerCount: 3 })
    const before = session.getState()
    expect(before.actionAvailability?.['lessons-3']).toBe(false)
    expect(anytimeIds(before)).toContain('exchange')

    const exchanged = exchangeOne(session, 'grain')
    expect(exchanged.state.players[0]!.resources).toMatchObject({ food: 2, grain: 3 })
    expect(exchanged.actionAvailability?.['lessons-3']).toBe(true)

    const played = playOccupation(session, 'lessons-3')
    expect(played.state.players[0]!.occupationPlayed).toContain(OCCUPATION)
    expect(played.state.players[0]!.resources).toMatchObject({ food: 0, grain: 3 })
  })

  it('converts one vegetable so the second Lessons occupation becomes payable', () => {
    const session = workSession({ food: 0, vegetable: 1 }, {
      configure: state => { state.players[0]!.occupationPlayed = ['__test_placeholder__'] },
    })
    expect(session.getState().actionAvailability?.lessons).toBe(false)

    const exchanged = exchangeOne(session, 'vegetable')
    expect(exchanged.state.players[0]!.resources).toMatchObject({ food: 1, vegetable: 0 })
    expect(exchanged.actionAvailability?.lessons).toBe(true)

    const played = playOccupation(session, 'lessons')
    expect(played.state.players[0]!.occupationPlayed).toContain(OCCUPATION)
    expect(played.state.players[0]!.resources.food).toBe(0)
  })

  it('offers no basic conversion without grain or vegetable', () => {
    const session = workSession({ food: 1 })
    const response = session.getState()
    expect(anytimeIds(response)).not.toContain('exchange')
    expect(session.takeAnytimeAction(0, 'exchange').ok).toBe(false)

    const grainOnly = workSession({ food: 1, grain: 2 })
    expect(basicOptions(grainOnly.takeAnytimeAction(0, 'exchange')).map(option => Object.keys(option.effectPreview?.resourcesPaid ?? {})))
      .toEqual([['grain']])
  })

  it('keeps card and wood conversions ahead of grain and vegetable so stored trade indexes still resolve', () => {
    const session = workSession({ grain: 1, vegetable: 1, wood: 1, sheep: 1 }, {
      moor: true,
      configure: state => {
        const player = state.players[0]!
        player.improvements = ['Major_Fireplace1']
        const room = player.roomTiles[0]!
        player.houseAnimals = { [`${room.row}-${room.col}`]: 'sheep' }
      },
    })
    const options = choiceOf(session.takeAnytimeAction(0, 'exchange')).filter(option => option.value !== 'cancel')
    const first = options.findIndex(option => option.sourceCard === BASIC_CONVERSION_SOURCE_ID)
    expect(options.slice(0, first).every(option => option.sourceCard === 'Major_Fireplace1')).toBe(true)
    expect(options.slice(first).map(option => option.effectPreview?.resourcesPaid))
      .toEqual([{ wood: 1 }, { grain: 1 }, { vegetable: 1 }])
    const fireplaceVegetable = options.find(option => option.sourceCard === 'Major_Fireplace1'
      && option.effectPreview?.resourcesPaid?.vegetable === 1)
    expect(fireplaceVegetable).toBeDefined()

    const restored = track(forkSession(session))
    const resolved = restored.resolveChoice(0, basicOption(restored.getState(), 'wood').value)
    expect(resolved.ok, resolved.error).toBe(true)
    expect(resolved.state.players[0]!.resources).toMatchObject({ wood: 0, fuel: (session.state.players[0]!.resources.fuel ?? 0) + 1 })
  })
})

const driveTo = (session: GameSession, kind: InteractionRequest['kind']): SessionResponse => {
  let response = startHarvestRoundEnd(session)
  for (let guard = 0; guard < 32; guard++) {
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId !== 'wait') throw new Error(`Harvest ended before ${kind}`)
    const { request, playerIndex } = response.interaction
    if (request.kind === kind && playerIndex === 0) return response
    if (request.kind === 'feed') response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
    else if (request.kind === 'heating') response = session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] })
    else if (request.kind === 'confirm-player-switch') response = session.resolveChoice(request.fromPlayerIndex, 'confirm')
    else if (request.kind === 'confirm-next-player') response = session.resolveChoice(playerIndex, 'confirm')
    else if (request.kind === 'animal-reorg') response = session.resolveChoice(playerIndex, 'confirm', { zones: request.zones })
    else if (request.kind === 'choice' || request.kind === 'select-trigger') {
      const decline = request.kind === 'select-trigger' ? '__pass__' : '__skip__'
      const option = request.options.find(entry => entry.value === decline) ?? request.options.find(entry => entry.disabled !== true)
      if (!option) throw new Error(`No enabled option in ${JSON.stringify(request)}`)
      response = session.resolveChoice(playerIndex, option.value)
    } else throw new Error(`No scripted answer for ${request.kind}`)
  }
  throw new Error(`Never reached ${kind}`)
}

const basicCatalog = (catalog: readonly { sourceId: string; from: Partial<Record<ResourceKey, number>> }[] | undefined) =>
  (catalog ?? []).filter(entry => entry.sourceId === BASIC_CONVERSION_SOURCE_ID).map(entry => entry.from)

describe('basic conversions in harvest catalogs', () => {
  it('lists grain, vegetable and Moor wood conversions once in feeding and heating', () => {
    const session = track(createMoorHarvestSession({ grain: [1, 0], wood: [1, 0] }))
    const heating = driveTo(session, 'heating')
    if (heating.interaction.stateId !== 'wait' || heating.interaction.request.kind !== 'heating') throw new Error('Expected heating')
    expect(basicCatalog(heating.interaction.request.exchangeCatalog)).toEqual([{ wood: 1 }, { grain: 1 }, { vegetable: 1 }])

    const feeding = driveTo(track(createMoorHarvestSession({ grain: [1, 0], wood: [1, 0] })), 'feed')
    if (feeding.interaction.stateId !== 'wait' || feeding.interaction.request.kind !== 'feed') throw new Error('Expected feeding')
    expect(basicCatalog(feeding.interaction.request.exchangeCatalog)).toEqual([{ wood: 1 }, { grain: 1 }, { vegetable: 1 }])
  })

  it('pays the feeding shortfall with the basic grain conversion counted once', () => {
    const session = track(createMoorHarvestSession({ grain: [2, 0] }))
    const feeding = driveTo(session, 'feed')
    if (feeding.interaction.stateId !== 'wait' || feeding.interaction.request.kind !== 'feed') throw new Error('Expected feeding')
    const grain = feeding.interaction.request.exchangeCatalog!.find(entry =>
      entry.sourceId === BASIC_CONVERSION_SOURCE_ID && entry.from.grain === 1)!
    expect(feeding.interaction.request.remaining).toBe(1)
    const settled = session.resolveChoice(0, 'confirm', {
      selections: [{ sourceId: grain.sourceId, exchangeIndex: grain.exchangeIndex, count: 1 }],
    })
    expect(settled.ok, settled.error).toBe(true)
    expect(settled.state.players[0]!.resources).toMatchObject({ grain: 1, begging: 0 })
  })
})

describe('basic conversions and retained exchange prompts', () => {
  it('accepts the stored Boar Spear recipe index of a snapshot saved before basic conversions joined the catalog', () => {
    const fixture: { snapshot: unknown; interaction: SessionResponse['interaction'] } = JSON.parse(gunzipSync(
      readFileSync(new URL('./fixtures/legacy-boar-spear-exchange.json.gz', import.meta.url))).toString())
    if (fixture.interaction.stateId !== 'wait' || fixture.interaction.request.kind !== 'choice') throw new Error('Expected a stored choice')
    const stored = fixture.interaction.request.options.find(option => option.sourceCard === 'E053_BoarSpear')!
    expect(stored.value).toBe('trade:0:1')

    const session = track(new GameSession(rehydrateState(fixture.snapshot as Parameters<typeof rehydrateState>[0])))
    const before = session.state.players[0]!.resources
    const expected = { boar: before.boar - 1, food: before.food + 4, grain: before.grain, vegetable: before.vegetable }
    const accepted = session.resolveChoice(0, stored.value)
    expect(accepted.ok, accepted.error).toBe(true)
    expect(accepted.state.players[0]!.resources).toMatchObject(expected)
  })
})
