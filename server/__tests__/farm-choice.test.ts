import { withActiveRegistry } from '../../shared/cards/active-registry'
import { createOfficialCardRegistry } from '../../shared/cards/__tests__/card-environment'
import { describe, expect, it } from 'vitest'
import { constructAction, constructFarmSelection } from '../../shared/actions/effects/construct.ts'
import type { ActionExecutionContext, ActionSpace, GameState, PlayerState } from '../../shared/contract/types.ts'
import { A014_CarpentersHammer } from '../../shared/cards/A/A014_CarpentersHammer'
import { A123_FrameBuilder } from '../../shared/cards/A/A123_FrameBuilder'

const dummySpace: ActionSpace = { id: 'construct', type: 'construct' } as unknown as ActionSpace

const buildRoomCtx = (
  player: PlayerState,
  actionContext?: Record<string, unknown>,
): ActionExecutionContext => ({
  state: { players: [player] } as unknown as GameState,
  player,
  space: dummySpace,
  actionContext,
})


const createPlayer = (): PlayerState => ({
  id: 'p1',
  name: 'P1',
  color: 'red',
  resources: {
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
  },
  rooms: 2,
  houseType: 'wood',
  fields: [],
  roomTiles: [
    { row: 2, col: 0 },
    { row: 1, col: 0 },
  ],
  stableTiles: [],
  improvements: [],
  minorHand: [],
  minorPlayed: [],
  occupationHand: [],
  occupationPlayed: [],
  houseAnimals: {},
  stableAnimals: {},
  pastures: [],
  fenceSegments: [],
  majorEffects: { wellRounds: 0 },
  startPlayer: false,
  activeModifiers: [],
  cardStates: {},
})

describe('farm choice', () => {
  it('quotes one and three rooms when a quantity discount leaves two unaffordable', () => {
    const player = createPlayer()
    Object.assign(player.resources, { wood: 5, reed: 6 })
    player.activeModifiers = [{
      type: 'bonus', cardId: 'quantity-discount', appliesTo: ['construct'],
      conditions: { minNumRooms: 3 }, discount: { wood: 10 }, optional: false,
    }]
    const context = buildRoomCtx(player)
    expect(constructFarmSelection(context).maxSelections).toBe(13)
    expect(constructAction.previewEffect!(context)).toMatchObject({
      kind: 'actionCosts', options: [{ amount: 1 }, { amount: 3 }],
    })
    expect(constructAction.resolveChoice!(context, 'confirm', {
      rooms: [{ row: 1, col: 1 }, { row: 2, col: 1 }],
    })).toMatchObject({ type: 'fail', recoverable: true })
    expect(constructFarmSelection(buildRoomCtx(player, { maxRooms: 2 })).maxSelections).toBe(2)
    expect(constructFarmSelection(buildRoomCtx(player, { exactCost: { wood: 5, reed: 2, max: 2 } })).maxSelections).toBe(2)
    expect(constructFarmSelection(buildRoomCtx(player, { allowedRoomTypes: ['clay'] })).maxSelections).toBe(0)
  })

  it('requires enough reachable tiles for the cheapest affordable batch', () => {
    const player = createPlayer()
    player.resources.reed = 4
    player.activeModifiers = [{
      type: 'bonus', cardId: 'quantity-discount', appliesTo: ['construct'],
      conditions: { minNumRooms: 2 }, discount: { wood: 10 }, optional: false,
    }]
    player.stableTiles = [{ row: 0, col: 1 }, { row: 1, col: 1 }, { row: 2, col: 1 }]
    const context = buildRoomCtx(player)
    expect(constructFarmSelection(context).maxSelections).toBe(1)
    expect(constructAction.costPreview!.canExecute!(context)).toBe(false)
  })

  it('finds a full replacement that only applies to the combined room cost', () => {
    const player = createPlayer()
    Object.assign(player.resources, { wood: 2, reed: 4, food: 1 })
    const context = buildRoomCtx(player)
    context.costBonuses = [{ choices: [{ discount: { wood: 8, food: -1 } }], optional: true }]
    expect(constructAction.costPreview!.canExecute!(context)).toBe(true)
    expect(constructAction.previewEffect!(context)).toMatchObject({ kind: 'actionCosts', options: [{ amount: 2 }] })
    player.resources.food = 0
    expect(constructAction.costPreview!.canExecute!(context)).toBe(false)
  })

  it('can combine a two-room discount with single-resource action trades', () => {
    const player = createPlayer()
    Object.assign(player.resources, { reed: 4, food: 2 })
    const context = buildRoomCtx(player)
    context.costTrades = [{ scope: 'action', from: { food: 1 }, to: { wood: 1 }, max: 2 }]
    context.costBonuses = [{ conditions: { minNumRooms: 2 }, discount: { wood: 8 } }]
    expect(constructAction.costPreview!.canExecute!(context)).toBe(true)
    expect(constructAction.previewEffect!(context)).toMatchObject({ kind: 'actionCosts', options: [{ amount: 2 }] })
    player.resources.food = 1
    expect(constructAction.costPreview!.canExecute!(context)).toBe(false)
  })

  it('keeps searching when a bundled action trade would overpay for one room', () => {
    const player = createPlayer()
    Object.assign(player.resources, { reed: 4, food: 1 })
    const context = buildRoomCtx(player)
    context.costTrades = [{ scope: 'action', from: { food: 1 }, to: { wood: 10 }, max: 1 }]
    expect(constructAction.costPreview!.canExecute!(context)).toBe(true)
    expect(constructAction.previewEffect!(context)).toMatchObject({ kind: 'actionCosts', options: [{ amount: 2 }] })
  })

  it('keeps searching when a trade group requires at least two units', () => {
    const player = createPlayer()
    player.resources.reed = 4
    const context = buildRoomCtx(player)
    context.costTrades = [{
      scope: 'unit', from: {}, to: { wood: 5 }, groupId: 'pair', groupMin: 2, groupMax: 2,
    }]
    expect(constructAction.costPreview!.canExecute!(context)).toBe(true)
    expect(constructAction.previewEffect!(context)).toMatchObject({ kind: 'actionCosts', options: [{ amount: 2 }] })
  })

  it('pays frame builder room costs using alternate clay payment', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer()
    player.houseType = 'clay'
    player.resources.wood = 1
    player.resources.clay = 3
    player.resources.reed = 2
    player.activeModifiers = [...(A123_FrameBuilder.impl.modifiers ?? [])]

    const interaction = constructFarmSelection(buildRoomCtx(player))!
    expect(interaction.farmType).toBe('room')
    if (interaction.farmType !== 'room') return

    const result = withActiveRegistry(ruleRegistry, () => constructAction.resolveChoice!(buildRoomCtx(player), 'confirm', {
      rooms: [interaction.selectableTiles[0]!],
    }))

    expect(result.type).toBe('ok')
    expect(player.resources.wood).toBe(1)
    expect(player.resources.clay).toBe(3)
    expect(player.resources.reed).toBe(2)
    expect(player.rooms).toBe(3)
    if (result.type !== 'ok') return
    expect(result.internalChildren?.beforeHostListeners).toMatchObject([
      {
        actionId: 'pay',
        params: {
          costType: 'construct',
          optionPrefix: 'pay:room',
        },
      },
    ])
  })

  it('requires an explicit payment choice when multiple room payments are legal', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer()
    player.houseType = 'stone'
    player.resources.wood = 1
    player.resources.stone = 5
    player.resources.reed = 2
    player.activeModifiers = [...(A123_FrameBuilder.impl.modifiers ?? [])]

    const interaction = constructFarmSelection(buildRoomCtx(player))!
    expect(interaction.farmType).toBe('room')
    if (interaction.farmType !== 'room') return

    const result = withActiveRegistry(ruleRegistry, () => constructAction.resolveChoice!(buildRoomCtx(player), 'confirm', {
      rooms: [interaction.selectableTiles[0]!],
    }))

    expect(result.type).toBe('request')
    if (result.type !== 'request') return
    expect(result.request.kind).toBe('choice')
  })

  it('rejects an unaffordable draft at submission', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer()
    player.resources.wood = 8
    player.resources.reed = 2
    player.activeModifiers = [
      ...(A014_CarpentersHammer.impl.modifiers ?? []),
    ]

    const interaction = constructFarmSelection(buildRoomCtx(player))!
    expect(interaction.farmType).toBe('room')
    if (interaction.farmType !== 'room') return
    expect(interaction.maxSelections).toBe(13)

    const result = withActiveRegistry(ruleRegistry, () => constructAction.resolveChoice!(buildRoomCtx(player), 'confirm', {
      rooms: interaction.selectableTiles.slice(0, 3),
    }))

    expect(result.type).toBe('fail')
  })

})
