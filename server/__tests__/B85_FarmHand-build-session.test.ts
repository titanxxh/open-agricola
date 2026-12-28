import type { GameSession as SessionRuleOwner } from '../game/authoritative-session'
import { describe, expect, it } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import type { FarmTilePosition, PlayerState } from '../../shared/contract/types'
import { getAvailableStableSupplyCount } from '../../shared/domain/supply-tokens'
import {
  computeAnimalZones,
  getLooseStableKeys,
  getTotalAnimalCapacity,
} from '../../shared/domain/animal-zones'
import { getExtraRoomCapacity } from '../../shared/cards/card-effects'
import {
  getFarmHandCandidates,
  getFarmHandStablePositions,
  readFarmHandPosition,
} from '../../shared/cards/B/B085_FarmHand'
import { positionKey } from '../../shared/domain/farm'
import { playerBoard } from '../../shared/domain'
import type { GameEvent } from '../../shared/contract/events'
import { runSelectionEffect } from '../../shared/actions/helpers/selection-effect-registry'
import { gainLeaf } from '../../shared/cards/helpers/pay-gain-node'
import { serializeStateForPlayer } from '../../shared/session/serialization'
import { EngineStack } from '../../shared/engine'
import { setWorkersAtHome } from '../../shared/domain/player'
import { confirmNextPlayer } from './_helpers/pending-confirms'

import '../../shared/cards/B/B085_FarmHand'
import '../../shared/cards/D/D102_SampleStableMaker'
import '../../shared/cards/E/E076_LumberPile'

const CARD_ID = 'B085_FarmHand'

const PLACEHOLDER = ['__test_placeholder__']

const make2x2Fields = (): FarmTilePosition[] => [
  { row: 0, col: 2 },
  { row: 0, col: 3 },
  { row: 1, col: 2 },
  { row: 1, col: 3 },
]

const FARM_HAND_TILE: FarmTilePosition = { row: 0, col: 2 }

const setupBuildStables = (overrides: Partial<PlayerState> = {}) => {
  const session = new GameSession(42, undefined, { playerCount: 2 })
  const state = session.getState().state
  state.currentPlayerIndex = 0
  for (const p of state.players) {
    p.minorHand = [...PLACEHOLDER]
    p.occupationHand = [...PLACEHOLDER]
  }
  const player = state.players[0]!
  player.occupationPlayed.push(CARD_ID)
  player.resources = { ...player.resources, wood: 10, food: 10, reed: 2 }
  player.fields = make2x2Fields().map((t) => ({ ...t, stacks: [] }))
  Object.assign(player, overrides)
  session.loadState(state)
  return session
}

const enterStableSelect = (session: GameSession) => {
  let resp = session.takeAction(0, 'farm-expansion')
  expect(resp.ok).toBe(true)
  expect(resp.interaction.stateId).toBe('wait')
  if (resp.interaction.stateId !== 'wait') throw new Error('expected wait')
  const stableOption = resp.interaction.request.options?.find(
    (option) => option.labelKey === 'actions.stables.name',
  )
  expect(stableOption).toBeDefined()
  resp = session.resolveChoice(0, stableOption!.value)
  expect(resp.ok).toBe(true)
  return resp
}

const findStableBuiltStables = (events: readonly GameEvent[]) =>
  events
    .filter((event): event is Extract<GameEvent, { type: 'farm.stableBuilt' }> =>
      event.type === 'farm.stableBuilt',
    )
    .flatMap((event) => event.stables)

describe('B85 FarmHand — build through Build Stables farm-select', () => {
  it('returns a newly built source-owned stable through D102 before starting round two', () => {
    const session = setupBuildStables()
    const state = session.state
    const owner = state.players[0]!
    owner.occupationPlayed.push('D102_SampleStableMaker')
    owner.resources.food = 20
    setWorkersAtHome(state, owner, 1)
    setWorkersAtHome(state, state.players[1]!, 0)
    session.loadState(state)
    enterStableSelect(session)
    let response = session.commitSelectionChoice(0, { specialStable: FARM_HAND_TILE })
    expect(response.ok).toBe(true)
    expect(session.withCtx(() => getExtraRoomCapacity(response.state.players[0]!))).toBe(1)
    expect(response.state.players[0]!.stableTiles).toEqual([])
    response = session.resolveChoice(0, '__done__')
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind).toBe('confirm-next-player')
    response = confirmNextPlayer(session)
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') throw new Error('expected optional return')
    const accept = response.interaction.request.options.find((option) => option.value !== '__skip__')!
    response = session.resolveChoice(0, accept.value)
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind).toBe('selection')
    response = session.commitSelectionChoice(0, { positions: [positionKey(FARM_HAND_TILE)] })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.round).toBe(2)
    const after = response.state.players[0]!
    expect(after.resources).toMatchObject({ wood: 9, grain: 1, food: 21 })
    expect(readFarmHandPosition(after)).toBeUndefined()
    expect(after.cardStates[CARD_ID]?.flagged).toBe(true)
    expect(session.withCtx(() => getExtraRoomCapacity(after))).toBe(0)
    expect(session.withCtx(() => getAvailableStableSupplyCount(response.state, after))).toBe(4)
    expect(response.interaction.stateId).toBe('idle')
  })
  it('B085 S1: playing Farm Hand through Lessons keeps the occupation in play', () => {
    const session = setupBuildStables({
      occupationHand: [CARD_ID],
      occupationPlayed: [],
    } as Partial<PlayerState>)

    const response = session.takeAction(0, 'lessons')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
  })

  it('B085 S2: Farm Expansion builds the special stable for two wood in a 2x2 field block', () => {
    const session = setupBuildStables()
    const resp = enterStableSelect(session)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const farm = resp.interaction.request.farm
    expect(farm?.farmType).toBe('stable')
    if (farm?.farmType !== 'stable') return

    const candidates = farm.specialStablePositions
    expect(candidates).toEqual([FARM_HAND_TILE])

    const before = session.withCtx(() => getAvailableStableSupplyCount(resp.state, resp.state.players[0]!))
    const woodBefore = resp.state.players[0]!.resources.wood

    const commit = session.commitSelectionChoice(0, { specialStable: FARM_HAND_TILE })
    expect(commit.ok).toBe(true)

    const after = commit.state.players[0]!
    expect(after.resources.wood).toBe(woodBefore - 2)
    expect(after.cardStates?.[CARD_ID]?.extraData?.position).toEqual(FARM_HAND_TILE)
    expect(after.cardStates?.[CARD_ID]?.flagged).toBe(true)
    expect(after.stableTiles.length).toBe(0)
    expect(session.withCtx(() => getAvailableStableSupplyCount(commit.state, after))).toBe(before - 1)
  })

  it('emits a special farm.stableBuilt item tagged with the source card', () => {
    const session = setupBuildStables()
    enterStableSelect(session)
    const commit = session.commitSelectionChoice(0, { specialStable: FARM_HAND_TILE })
    expect(commit.ok).toBe(true)

    const stables = findStableBuiltStables(commit.state.events)
    expect(stables).toEqual([
      {
        playerId: commit.state.players[0]!.id,
        row: FARM_HAND_TILE.row,
        col: FARM_HAND_TILE.col,
        kind: 'special',
        sourceCardId: CARD_ID,
      },
    ])
  })

  it('builds an ordinary stable as kind=normal without a source card', () => {
    const session = setupBuildStables({
      occupationPlayed: [],
      fields: [{ row: 0, col: 2, stacks: [] }],
    } as Partial<PlayerState>)
    const resp = enterStableSelect(session)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const farm = resp.interaction.request.farm
    expect(farm?.farmType).toBe('stable')
    if (farm?.farmType !== 'stable') return
    expect(farm.specialStablePositions).toBeUndefined()

    const target = farm.selectableTiles?.[0]
    expect(target).toBeDefined()
    const commit = session.commitSelectionChoice(0, { stables: [target!] })
    expect(commit.ok).toBe(true)

    const stables = findStableBuiltStables(commit.state.events)
    expect(stables).toEqual([
      {
        playerId: commit.state.players[0]!.id,
        row: target!.row,
        col: target!.col,
        kind: 'normal',
      },
    ])
  })

  it('B085 S5-S6: the special stable provides one room and no animal capacity', () => {
    const session = setupBuildStables()
    enterStableSelect(session)
    const commit = session.commitSelectionChoice(0, { specialStable: FARM_HAND_TILE })
    expect(commit.ok).toBe(true)

    const after = commit.state.players[0]!
    const specialStableKey = positionKey(FARM_HAND_TILE)
    expect(after.stableTiles.length).toBe(0)
    expect(getLooseStableKeys(after)).not.toContain(specialStableKey)
    const zones = session.withCtx(() => computeAnimalZones(after, commit.state))
    expect(zones.map((zone) => zone.id)).not.toContain(`stable:${specialStableKey}`)
    expect(session.withCtx(() => getTotalAnimalCapacity(after, commit.state))).toBe(1)
    expect(session.withCtx(() => getExtraRoomCapacity(after))).toBe(1)
  })

  it('rejects a submission that reuses the FarmHand tile as an ordinary stable', () => {
    const session = setupBuildStables()
    enterStableSelect(session)
    const commit = session.commitSelectionChoice(0, {
      stables: [FARM_HAND_TILE],
      specialStable: FARM_HAND_TILE,
    })
    expect(commit.ok).toBe(false)
    expect(commit.state.players[0]!.cardStates?.[CARD_ID]?.flagged).toBeFalsy()
    expect(readFarmHandPosition(commit.state.players[0]!)).toBeUndefined()
  })

  it('rejects a FarmHand position that is not the centre of a 2×2 field block', () => {
    const session = setupBuildStables()
    enterStableSelect(session)
    const commit = session.commitSelectionChoice(0, { specialStable: { row: 2, col: 0 } })
    expect(commit.ok).toBe(false)
    expect(commit.state.players[0]!.cardStates?.[CARD_ID]?.flagged).toBeFalsy()
    expect(readFarmHandPosition(commit.state.players[0]!)).toBeUndefined()
  })

  it('B085 S4: the special stable cannot be built a second time', () => {
    const session = setupBuildStables()
    enterStableSelect(session)
    const first = session.commitSelectionChoice(0, { specialStable: FARM_HAND_TILE })
    expect(first.ok).toBe(true)

    const after = first.state.players[0]!
    expect(after.cardStates?.[CARD_ID]?.flagged).toBe(true)
    expect(getFarmHandStablePositions(first.state, after)).toEqual([])
  })

  it('exposes specialStablePositions only through the farm-expansion entry, not the base stable selection', () => {
    const session = setupBuildStables()
    const resp = enterStableSelect(session)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const farm = resp.interaction.request.farm
    expect(farm?.farmType).toBe('stable')
    if (farm?.farmType !== 'stable') return
    expect(farm.specialStablePositions).toEqual([FARM_HAND_TILE])

    const baseSelection = session.withCtx(() => playerBoard(resp.state, 0).farmInteraction.selectableTiles('stable', {}))
    expect(
      (baseSelection as { specialStablePositions?: unknown }).specialStablePositions,
    ).toBeUndefined()
  })
})

describe('B85 FarmHand — candidate detection', () => {
  it('returns the top-left of a contiguous 2×2 field block', () => {
    const player = setupBuildStables().getState().state.players[0]!
    expect(getFarmHandCandidates(player)).toEqual([FARM_HAND_TILE])
  })

  it('B085 S3: four fields outside a 2x2 block do not offer the special stable', () => {
    const session = setupBuildStables({
      fields: [
        { row: 0, col: 0, stacks: [] },
        { row: 0, col: 2, stacks: [] },
        { row: 2, col: 0, stacks: [] },
        { row: 2, col: 2, stacks: [] },
      ],
    } as Partial<PlayerState>)
    const player = session.getState().state.players[0]!
    expect(getFarmHandCandidates(player)).toEqual([])
  })
})

describe('B85 FarmHand — return-stable lifecycle (#187)', () => {
  const buildSpecialStable = () => {
    const session = setupBuildStables()
    enterStableSelect(session)
    const commit = session.commitSelectionChoice(0, { specialStable: FARM_HAND_TILE })
    expect(commit.ok).toBe(true)
    const player = commit.state.players[0]!
    expect(readFarmHandPosition(player)).toEqual(FARM_HAND_TILE)
    expect(session.withCtx(() => getExtraRoomCapacity(player))).toBe(1)
    return { session, state: commit.state, player }
  }

  const positionStr = positionKey(FARM_HAND_TILE)

  it('E76 return clears the FarmHand stable and reverses its lifecycle', () => {
    const { session: ruleSession, state, player } = buildSpecialStable()
    const supplyBefore = ruleSession.withCtx(() => getAvailableStableSupplyCount(state, player))

    const flow = ruleSession.withCtx(() => runSelectionEffect('lumber-pile-return-stables', {
      player,
      positions: [positionStr],
      cards: [],
      sourceCard: 'E076_LumberPile',
      state,
    }))

    expect(flow).toEqual(gainLeaf('E076_LumberPile', { wood: 3 }))
    expect(readFarmHandPosition(player)).toBeUndefined()
    expect(player.cardStates?.[CARD_ID]?.flagged).toBe(true)
    expect(ruleSession.withCtx(() => getExtraRoomCapacity(player))).toBe(0)
    expect(ruleSession.withCtx(() => getAvailableStableSupplyCount(state, player))).toBe(supplyBefore + 1)
    expect(player.stableTiles).toEqual([])
  })

  it('D102 return clears the FarmHand stable and reverses its lifecycle', () => {
    const { session: ruleSession, state, player } = buildSpecialStable()
    const supplyBefore = ruleSession.withCtx(() => getAvailableStableSupplyCount(state, player))

    const flow = ruleSession.withCtx(() => runSelectionEffect('sample-stable-maker-return', {
      player,
      positions: [positionStr],
      cards: [],
      sourceCard: 'D102_SampleStableMaker',
      state,
    }))

    expect(flow).toEqual(gainLeaf('D102_SampleStableMaker', { wood: 1, grain: 1, food: 1 }))
    expect(readFarmHandPosition(player)).toBeUndefined()
    expect(player.cardStates?.[CARD_ID]?.flagged).toBe(true)
    expect(ruleSession.withCtx(() => getExtraRoomCapacity(player))).toBe(0)
    expect(ruleSession.withCtx(() => getAvailableStableSupplyCount(state, player))).toBe(supplyBefore + 1)
  })

  it('does not create an animal-reorganization flow when returning the FarmHand stable', () => {
    const { session: ruleSession, state, player } = buildSpecialStable()
    const capacityBefore = ruleSession.withCtx(() => getTotalAnimalCapacity(player, state))

    const flow = ruleSession.withCtx(() => runSelectionEffect('lumber-pile-return-stables', {
      player,
      positions: [positionStr],
      cards: [],
      sourceCard: 'E076_LumberPile',
      state,
    }))

    expect(flow).toEqual(gainLeaf('E076_LumberPile', { wood: 3 }))
    const zones = ruleSession.withCtx(() => computeAnimalZones(player, state))
    expect(zones.map((zone) => zone.id)).not.toContain(`stable:${positionStr}`)
    expect(ruleSession.withCtx(() => getTotalAnimalCapacity(player, state))).toBe(capacityBefore)
  })

  it('offers no FarmHand position on a later Build Stables once it has been returned', () => {
    const returnedSession = setupBuildStables({
      cardStates: { [CARD_ID]: { flagged: true, extraData: {} } },
    } as Partial<PlayerState>)
    const state = returnedSession.getState().state
    const player = state.players[0]!

    expect(readFarmHandPosition(player)).toBeUndefined()
    expect(getFarmHandStablePositions(state, player)).toEqual([])

    const resp = enterStableSelect(returnedSession)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const farm = resp.interaction.request.farm
    expect(farm?.farmType).toBe('stable')
    if (farm?.farmType !== 'stable') return
    expect(farm.specialStablePositions).toBeUndefined()
  })
})

describe('B85 FarmHand — snapshot specialStables display field', () => {
  const serializeFor = (ruleOwner: SessionRuleOwner, state: ReturnType<GameSession['getState']>['state'], viewerId: string) =>
    ruleOwner.withCtx(() => serializeStateForPlayer(state, [viewerId], { engineStack: new EngineStack() }))

  it('omits specialStables before the FarmHand stable is built', () => {
    const session = setupBuildStables()
    const state = session.getState().state
    const view = serializeFor(session, state, state.players[0]!.id)
    expect(view.players[0]!.specialStables).toEqual([])
  })

  it('derives a built specialStable entry for the owner after building', () => {
    const session = setupBuildStables()
    enterStableSelect(session)
    const commit = session.commitSelectionChoice(0, { specialStable: FARM_HAND_TILE })
    expect(commit.ok).toBe(true)

    const ownerId = commit.state.players[0]!.id
    const ownerView = serializeFor(session, commit.state, ownerId)
    expect(ownerView.players[0]!.specialStables).toEqual([
      { position: FARM_HAND_TILE, sourceCardId: CARD_ID },
    ])
  })

  it('exposes the built specialStable to opponents too (board is public)', () => {
    const session = setupBuildStables()
    enterStableSelect(session)
    const commit = session.commitSelectionChoice(0, { specialStable: FARM_HAND_TILE })
    expect(commit.ok).toBe(true)

    const opponentView = serializeFor(session, commit.state, commit.state.players[1]!.id)
    expect(opponentView.players[0]!.specialStables).toEqual([
      { position: FARM_HAND_TILE, sourceCardId: CARD_ID },
    ])
  })

  it('clears specialStables after the FarmHand stable is returned', () => {
    const session = setupBuildStables()
    enterStableSelect(session)
    const commit = session.commitSelectionChoice(0, { specialStable: FARM_HAND_TILE })
    expect(commit.ok).toBe(true)

    const player = commit.state.players[0]!
    session.withCtx(() => runSelectionEffect('lumber-pile-return-stables', {
      player,
      positions: [positionKey(FARM_HAND_TILE)],
      cards: [],
      sourceCard: 'E076_LumberPile',
      state: commit.state,
    }))

    const view = serializeFor(session, commit.state, player.id)
    expect(view.players[0]!.specialStables).toEqual([])
  })
})
