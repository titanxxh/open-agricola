import { describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import {
  executeCardListener,
  getRegisteredCardListeners,
  type CardListenerContext,
} from '../../shared/cards/card-listeners'
import { getCardEffect } from '../../shared/cards/card-effects'
import { writeCardExtraData } from '../../shared/cards/helpers/card-state'
import { meetsCardPrerequisites } from '../../shared/cards/helpers/prerequisites'
import { familySize, workersAvailable, setWorkersAtHome } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { sessionOptions } from './_helpers/card-regression-session'
import type { ActionFlow, GameState, PlayerState, Resource } from '../../shared/contract/types'
import type { DraftGameEvent } from '../../shared/contract/events'
import { M036_PeatMoss } from '../../shared/cards/M/M036_PeatMoss'

import '../../shared/cards/register-all'

const PLACEHOLDER = '__test_placeholder__'

const fullResources = (overrides: Partial<Resource> = {}): Resource => ({
  wood: 0,
  clay: 0,
  reed: 0,
  stone: 0,
  food: 0,
  grain: 0,
  vegetable: 0,
  sheep: 0,
  boar: 0,
  cattle: 0,
  begging: 0,
  fuel: 0,
  horse: 0,
  ...overrides,
})

const setup = () => {
  const session = new GameSession(384, undefined, {
    playerCount: 2,
    enableFarmersOfTheMoor: true,
    allowIncompleteFarmersOfTheMoorMinorDeal: true,
  })
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = 1
  for (const player of state.players) {
    player.resources = fullResources()
    player.minorHand = [PLACEHOLDER]
    player.occupationHand = [PLACEHOLDER]
    player.minorPlayed = []
    player.occupationPlayed = []
    player.improvements = []
    player.fields = []
    player.pastures = []
    player.stableTiles = []
    player.farmTerrain = []
    setWorkersAtHome(state, player, 2)
  }
  session.loadState(state)
  return session
}

const expectWait = (resp: SessionResponse) => {
  expect(resp.ok).toBe(true)
  expect(resp.interaction.stateId).toBe('wait')
  if (resp.interaction.stateId !== 'wait') throw new Error('expected wait')
  return resp.interaction
}

const chooseByLabel = (resp: SessionResponse, labelKey: string) => {
  expectWait(resp)
  const option = sessionOptions(resp).find(entry => entry.labelKey === labelKey)
  expect(option).toBeDefined()
  return option!
}

const chooseNonSkip = (resp: SessionResponse) => {
  expectWait(resp)
  const option = sessionOptions(resp).find(entry => entry.value !== '__skip__')
  expect(option).toBeDefined()
  return option!
}

const chooseConstructIfOffered = (session: GameSession, resp: SessionResponse) => {
  const interaction = expectWait(resp)
  if (interaction.request.kind === 'farm-select') return resp
  return session.resolveChoice(0, chooseByLabel(resp, 'actions.construct.name').value)
}

const selectRooms = (session: GameSession, resp: SessionResponse, count: number) => {
  const interaction = expectWait(resp)
  if (interaction.request.kind !== 'farm-select' || interaction.request.farm.farmType !== 'room') throw new Error('expected room farm')
  expect(interaction.request.farm.maxSelections).toBeGreaterThanOrEqual(count)
  return session.commitSelectionChoice(interaction.playerIndex, {
    rooms: interaction.request.farm.selectableTiles.slice(0, count),
  })
}

const selectStables = (session: GameSession, resp: SessionResponse, count: number) => {
  const interaction = expectWait(resp)
  if (interaction.request.kind !== 'farm-select' || interaction.request.farm.farmType !== 'stable') throw new Error('expected stable farm')
  expect(interaction.request.farm.maxSelections).toBeGreaterThanOrEqual(count)
  return session.commitSelectionChoice(interaction.playerIndex, {
    stables: interaction.request.farm.selectableTiles.slice(0, count),
  })
}

const listenerById = (ruleOwner: GameSession, id: string) => {
  const listener = ruleOwner.withCtx(() => getRegisteredCardListeners()).find((entry) => entry.id === id)
  expect(listener).toBeDefined()
  return listener!
}

const context = (
  cardId: string,
  actionId: string,
  player: PlayerState,
  state: GameState,
  overrides: Partial<CardListenerContext> = {},
) => ({
  state,
  player,
  space: state.actionSpaces.find((space) => space.id === 'forest')!,
  actionId,
  phase: 'after',
  result: { type: 'ok' },
  ...overrides,
}) as unknown as CardListenerContext

const moved = (resource: keyof Resource, amount: number): DraftGameEvent<'resource.moved'> => ({
  type: 'resource.moved',
  resources: { [resource]: amount } as Partial<Resource>,
  from: { kind: 'actionSpace', spaceId: 'forest' },
  to: { kind: 'player', playerId: 'p1' },
  reason: 'collect',
})

const exchanged = (exchangeSource: string): DraftGameEvent<'resource.exchanged'> => ({
  type: 'resource.exchanged',
  paid: { wood: 1 },
  gained: { food: 2 },
  paidFrom: { kind: 'player', playerId: 'p1' },
  paidTo: { kind: 'supply' },
  gainedFrom: { kind: 'supply' },
  gainedTo: { kind: 'player', playerId: 'p1' },
  exchangeSource,
})

const actionIds = (flow: ActionFlow | undefined): string[] => {
  if (!flow) return []
  if (flow.type === 'leaf') return [flow.actionId]
  if ('children' in flow) return flow.children.flatMap(actionIds)
  return []
}

describe('M036 Peat Moss', () => {
  it('requires no visible moors', () => {
    const session = setup()
    const player = session.state.players[0]!
    expect(session.withCtx(() => meetsCardPrerequisites(player, M036_PeatMoss, 1, session.state))).toBe(true)
    player.farmTerrain = [{ row: 0, col: 0, kind: 'moor' }]
    expect(session.withCtx(() => meetsCardPrerequisites(player, M036_PeatMoss, 1, session.state))).toBe(false)
  })

  it('builds a wooden room for 3 wood and 1 reed', () => {
    const session = setup()
    const player = session.state.players[0]!
    player.minorPlayed = ['M036_PeatMoss']
    player.resources = fullResources({ wood: 3, reed: 1 })
    session.loadState(session.state)

    let resp = session.takeAction(0, 'farm-expansion')
    resp = chooseConstructIfOffered(session, resp)
    resp = selectRooms(session, resp, 1)

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.rooms).toBe(3)
    expect(resp.state.players[0]!.resources.wood).toBe(0)
    expect(resp.state.players[0]!.resources.reed).toBe(0)
  })

  it('builds two wooden rooms for 6 wood and 2 reed', () => {
    const session = setup()
    const player = session.state.players[0]!
    player.minorPlayed = ['M036_PeatMoss']
    player.resources = fullResources({ wood: 6, reed: 2 })
    session.loadState(session.state)

    let resp = session.takeAction(0, 'farm-expansion')
    resp = chooseConstructIfOffered(session, resp)
    resp = selectRooms(session, resp, 2)

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.rooms).toBe(4)
    expect(resp.state.players[0]!.resources.wood).toBe(0)
    expect(resp.state.players[0]!.resources.reed).toBe(0)
  })
})

describe('M037 Building Plan', () => {
  it('places up to two free stables after a two-room build', () => {
    const session = setup()
    const player = session.state.players[0]!
    player.minorPlayed = ['M037_BuildingPlan']
    player.resources = fullResources({ wood: 10, reed: 4 })
    session.loadState(session.state)

    let resp = session.takeAction(0, 'farm-expansion')
    resp = chooseConstructIfOffered(session, resp)
    resp = selectRooms(session, resp, 2)
    resp = session.resolveChoice(0, chooseNonSkip(resp).value)
    resp = selectStables(session, resp, 2)

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.stableTiles).toHaveLength(2)
    expect(resp.state.players[0]!.resources.wood).toBe(0)
  })
})

describe('M061 Hay Wagon', () => {
  it('offers Build Rooms or Renovation after enough building resources from an accumulation space', () => {
    const session = setup()
    const state = session.state
    const player = state.players[0]!
    player.id = 'p1'
    player.minorPlayed = ['M061_HayWagon']
    const events = [moved('wood', 3)]

    const result = session.withCtx(() => executeCardListener(listenerById(session, 'M061-hay-wagon-after-collect'), context('M061_HayWagon', 'collect', player, state, {
      actionEvents: events,
      transactionEvents: events,
    })))

    expect(result?.flow).toMatchObject({ type: 'xor', optional: true })
    expect(actionIds(result?.flow)).toEqual(['construct', 'renovate-house'])
    if (result?.flow?.type !== 'xor') throw new Error('expected Hay Wagon action choices')
    for (const child of result.flow.children) {
      expect(child.type).toBe('leaf')
      if (child.type === 'leaf') expect(child.actionContext?.trueAction).not.toBe(false)
    }
  })

  it('does not trigger below the accumulation thresholds', () => {
    const session = setup()
    const state = session.state
    const player = state.players[0]!
    player.id = 'p1'
    player.minorPlayed = ['M061_HayWagon']
    const events = [moved('wood', 2), moved('reed', 1)]

    const result = session.withCtx(() => executeCardListener(listenerById(session, 'M061-hay-wagon-after-collect'), context('M061_HayWagon', 'collect', player, state, {
      actionEvents: events,
      transactionEvents: events,
    })))

    expect(result).toBeUndefined()
  })

  it.each([
    { rooms: 2, family: 2, food: 20 },
    { rooms: 3, family: 3, food: 21 },
  ])('Build Rooms from $rooms rooms triggers Family Friendly Home only with a spare room', ({ rooms, family, food }) => {
    const session = createWorkSession({
      options: { enableFarmersOfTheMoor: true },
      configure: state => {
        const player = state.players[0]!
        player.farmTerrain = []
        player.minorPlayed = ['M061_HayWagon', 'A021_FamilyFriendHome']
        player.occupationPlayed = ['A086_AnimalTamer']
        player.resources = fullResources({ wood: 2, reed: 2, horse: 2, food: 20 })
        player.rooms = rooms
        if (rooms === 3) player.roomTiles.push({ row: 0, col: 0 })
        state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 3
      },
    })

    let resp = session.takeAction(0, 'forest')
    expect(workersAvailable(resp.state, resp.state.players[0]!)).toBe(1)
    resp = session.resolveChoice(0, chooseByLabel(resp, 'actions.construct.name').value)
    expect(workersAvailable(resp.state, resp.state.players[0]!)).toBe(1)
    resp = selectRooms(session, resp, 1)

    expect(resp.ok).toBe(true)
    const owner = resp.state.players[0]!
    expect(owner.rooms).toBe(rooms + 1)
    expect(familySize(owner)).toBe(family)
    expect(owner.resources).toMatchObject({ food, wood: 0, reed: 0 })
    expect(workersAvailable(resp.state, owner)).toBe(1)
    expect(resp.state.actionSpaces.find((space) => space.id === 'farm-expansion')?.takenBy).toEqual([])
    session.dispose()
  })

  it('grants a Renovation without using a redevelopment space for Countryman', () => {
    const session = createWorkSession({
      options: { enableFarmersOfTheMoor: true, playerCount: 5 },
      configure: state => {
        const player = state.players[0]!
        player.farmTerrain = []
        player.minorPlayed = ['M061_HayWagon']
        player.occupationPlayed = ['D175_Countryman']
        player.fields = [{ row: 1, col: 1, stacks: [] }]
        player.resources = fullResources({ clay: 2, reed: 1, grain: 1 })
        state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 3
      },
    })
    const offered = session.takeAction(0, 'forest')
    const result = session.resolveChoice(0, chooseByLabel(offered, 'actions.renovate-house.name').value)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.houseType).toBe('clay')
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 3, clay: 0, reed: 0, grain: 1 })
    expect(expectWait(result).request.kind).toBe('confirm-next-player')
    expect(result.state.actionSpaces.filter(space => space.takenBy.length).map(space => space.id)).toEqual(['forest'])
    session.dispose()
  })
})

describe('M091 Routine Work', () => {
  it('requires no major or minor improvements', () => {
    const session = setup()
    const player = session.state.players[0]!

    expect(session.withCtx(() => meetsCardPrerequisites(player, { id: 'M091_RoutineWork', prerequisite: 'No Improvements' }, session.state.round, session.state))).toBe(true)

    player.minorPlayed = ['A001_Shelter']
    expect(session.withCtx(() => meetsCardPrerequisites(player, { id: 'M091_RoutineWork', prerequisite: 'No Improvements' }, session.state.round, session.state))).toBe(false)
  })

  it('marks craft buildings used from resource.exchanged exchangeSource', () => {
    const session = setup()
    const state = session.state
    state.roundPhase = 'feeding'
    const player = state.players[0]!
    player.id = 'p1'
    player.minorPlayed = ['M091_RoutineWork']
    const events = [exchanged('Major_Joinery')]

    const result = session.withCtx(() => executeCardListener(listenerById(session, 'M091-routine-work-after-exchange'), context('M091_RoutineWork', 'exchange', player, state, {
      actionEvents: events,
      transactionEvents: events,
    })))

    expect(result?.flow).toMatchObject({
      type: 'leaf',
      actionId: 'special-effect',
      sourceCard: 'M091_RoutineWork',
      params: { kind: 'set-extra-data', key: `usedCraftBuildingIds:${state.round}`, value: ['Major_Joinery'] },
    })
  })

  it('does not mark FoM stalls as used food craft buildings', () => {
    const session = setup()
    const state = session.state
    state.roundPhase = 'feeding'
    const player = state.players[0]!
    player.id = 'p1'
    player.minorPlayed = ['M091_RoutineWork']
    const events = [exchanged('Major_Moor_FurnitureStall')]

    const exchangeResult = session.withCtx(() => executeCardListener(listenerById(session, 'M091-routine-work-after-exchange'), context('M091_RoutineWork', 'exchange', player, state, {
      actionEvents: events,
      transactionEvents: events,
    })))
    const tradeAppliedResult = session.withCtx(() => executeCardListener(listenerById(session, 'M091-routine-work-trade-applied'), context('M091_RoutineWork', 'trade-applied', player, state, {
      phase: 'immediatelyAfter',
      extraData: { sourceId: 'Major_Moor_FurnitureStall' },
    })))

    expect(exchangeResult).toBeUndefined()
    expect(tradeAppliedResult).toBeUndefined()
  })

  it('offers fuel or food for each unused craft building', () => {
    const session = setup()
    const state = session.state
    const player = state.players[0]!
    player.minorPlayed = ['M091_RoutineWork']
    player.improvements = ['Major_Joinery', 'Major_Pottery', 'Major_Basket']
    writeCardExtraData(player, 'M091_RoutineWork', `usedCraftBuildingIds:${state.round}`, ['Major_Joinery'])

    const flow = session.withCtx(() => session.withCtx(() => getCardEffect('M091_RoutineWork'))?.onEndHarvestFeedingPhase?.(state, player))

    expect(flow?.type).toBe('seq')
    const seq = flow as Extract<ActionFlow, { type: 'seq' }>
    expect(seq.children).toHaveLength(2)
    for (const child of seq.children) {
      expect(child.type).toBe('xor')
      if (child.type !== 'xor') continue
      expect(child.optional).toBeUndefined()
      expect(actionIds(child).sort()).toEqual(['gain', 'gain'])
      expect(child.children).toEqual([
        expect.objectContaining({ type: 'leaf', actionId: 'gain', params: { fuel: 1 } }),
        expect.objectContaining({ type: 'leaf', actionId: 'gain', params: { food: 1 } }),
      ])
    }
  })

  it('starts each harvest with every craft building unused', () => {
    const session = setup()
    const state = session.state
    const player = state.players[0]!
    player.minorPlayed = ['M091_RoutineWork']
    player.improvements = ['Major_Joinery', 'Major_Pottery']
    writeCardExtraData(player, 'M091_RoutineWork', `usedCraftBuildingIds:${state.round - 3}`, ['Major_Joinery', 'Major_Pottery'])

    const flow = session.withCtx(() => getCardEffect('M091_RoutineWork')?.onEndHarvestFeedingPhase?.(state, player))

    expect(flow?.type).toBe('seq')
    expect((flow as Extract<ActionFlow, { type: 'seq' }>).children).toHaveLength(2)
  })

  it('returns no reward when every craft building was used this harvest', () => {
    const session = setup()
    const state = session.state
    const player = state.players[0]!
    player.minorPlayed = ['M091_RoutineWork']
    player.improvements = ['Major_Joinery', 'Major_Pottery']
    writeCardExtraData(player, 'M091_RoutineWork', `usedCraftBuildingIds:${state.round}`, ['Major_Joinery', 'Major_Pottery'])

    const flow = session.withCtx(() => session.withCtx(() => getCardEffect('M091_RoutineWork'))?.onEndHarvestFeedingPhase?.(state, player))

    expect(flow).toBeUndefined()
  })

  it('does not offer rewards for FoM stalls', () => {
    const session = setup()
    const state = session.state
    const player = state.players[0]!
    player.minorPlayed = ['M091_RoutineWork']
    player.improvements = ['Major_Moor_FurnitureStall', 'Major_Moor_CeramicsStall', 'Major_Moor_BasketStall']

    const flow = session.withCtx(() => session.withCtx(() => getCardEffect('M091_RoutineWork'))?.onEndHarvestFeedingPhase?.(state, player))

    expect(flow).toBeUndefined()
  })
})
