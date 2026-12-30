import type {
  ActionDefinition, ActionExecutionResult, ActionFlow, ActionMutationContext, FarmTilePosition, GameState, PlayerState,
} from '../../contract/types'
import { getActionDefinition } from '../../actions/action-definition-lookup'
import { hasCollectableResources } from '../../actions/effects/collect'
import { deriveCanBeExecutedByFlow, initializeFlowDerivedCanBeExecutedByPlayer } from '../../actions/flow'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { farmTileRequest, readFarmTiles, refreshFarmTiles, requestFarmTiles, type FarmTileSelection } from '../../actions/helpers/farm-tile-request'
import { countCanalsLeftInSupply, countTileWater, getCanalEdgesInReach } from '../../domain/canals'
import { commitFarmOperation } from '../../domain/farm-operations'
import { getUsableFarmyardTilePositions } from '../../domain/farmyard-usage'
import { getMill, getMillLevel } from '../../domain/mills'
import { coverActionSpace, registerActionSpaceCover, type ActionSpaceCover } from '../action-space-cover'
import type { CardImpl } from '../registry'

type MillGood = 'grain' | 'vegetable' | 'clay' | 'reed' | 'boar' | 'fruit' | 'cider' | 'canal'

const FOOD_BY_LEVEL = [0, 1, 2, 2, 3]
const POINTS_BY_LEVEL = [0, 0, 1, 1, 2]
const LEVEL_OF_SPECIAL_GOOD = 3

const storedGoods = (player: PlayerState, cardId: string): Record<string, number> =>
  player.cardStates?.[cardId]?.counters ?? {}

const isLoaded = (player: PlayerState, cardId: string): boolean =>
  Object.values(storedGoods(player, cardId)).some(amount => amount > 0)

const bonusFlow = (player: PlayerState, cardId: string, good: MillGood): Extract<ActionFlow, { type: 'leaf' }> | undefined => {
  const level = getMillLevel(player, cardId)
  if (level === 0 || isLoaded(player, cardId)) return undefined
  return {
    type: 'leaf',
    actionId: 'store-on-card',
    sourceCard: cardId,
    params: { food: FOOD_BY_LEVEL[level], ...(level >= LEVEL_OF_SPECIAL_GOOD ? { [good]: 1 } : {}) },
  }
}

const openMillTiles = (player: PlayerState): FarmTilePosition[] =>
  player.mills === undefined
    ? []
    : getUsableFarmyardTilePositions(player).filter(tile => countTileWater(player, tile) > 0)

const tileSelection = (player: PlayerState): FarmTileSelection =>
  ({ selectionKind: 'farm-position', selectableTiles: openMillTiles(player), minSelections: 1, maxSelections: 1 })

const registerPlacement = (cardId: string, good: MillGood, spaceId: string): ActionFlow => {
  const id = `card_${cardId}_place`
  const placeOn = (
    { state, player, eventSink }: Pick<ActionMutationContext, 'state' | 'player' | 'eventSink'>,
    { row, col }: FarmTilePosition,
  ): ActionExecutionResult => {
    const space = state.actionSpaces.find(entry => entry.id === spaceId)
    if (!space || getMill(player, cardId)) return { type: 'fail', errorKey: 'log.actionNotAvailable' }
    const farmOperations = [commitFarmOperation(player, {
      kind: 'mill', mill: { cardId, row, col }, positions: [{ row, col }], sourceCardId: cardId,
    }, eventSink)]
    coverActionSpace(space, cardId)
    const bonus = bonusFlow(player, cardId, good)
    return bonus ? { type: 'flow', flow: bonus, farmOperations } : { type: 'ok', farmOperations }
  }

  registerAdHocAction({
    id,
    nameKey: 'actions.irrigation-mill-place.name',
    descriptionKey: 'actions.irrigation-mill-place.description',
    roundAvailable: 1,
    gainPerRound: {},
    canBeExecutedByPlayer: (_state, player) => openMillTiles(player).length > 0,
    projectInteractionRequest: ({ player, afterAnytime }, request) =>
      afterAnytime ? refreshFarmTiles(id, tileSelection(player)) : { request },
    execute: context => {
      const [tile, ...others] = openMillTiles(context.player)
      if (tile && others.length === 0) return placeOn(context, tile)
      const selection = tileSelection(context.player)
      return requestFarmTiles(farmTileRequest(selection), selection, 'actions.irrigation-mill-place.description')
    },
    resolveChoice: (context, _choice, payload) => {
      const selected = readFarmTiles(context.player, tileSelection(context.player), payload)
      return selected.ok ? placeOn(context, selected.tiles[0]!) : { type: 'fail', errorKey: selected.errorKey, recoverable: true }
    },
  })
  return { type: 'leaf', actionId: id, sourceCard: cardId }
}

const loadedMills = (player: PlayerState): string[] =>
  (player.mills ?? []).map(({ cardId }) => cardId).filter(cardId => isLoaded(player, cardId))

const unloadFlow = (state: GameState, player: PlayerState): ActionFlow => {
  const loads = loadedMills(player).map(cardId => ({ cardId, stored: storedGoods(player, cardId) }))
  const canals = loads.filter(({ stored }) => (stored.canal ?? 0) > 0)
  const buildable = Math.min(
    canals.length,
    countCanalsLeftInSupply(state.players),
    getCanalEdgesInReach(player, canals.length).length,
  )
  return {
    type: 'seq',
    children: [
      ...loads.map(({ cardId, stored }): ActionFlow => ({
        type: 'leaf',
        actionId: 'take-from-card',
        sourceCard: cardId,
        params: Object.fromEntries(Object.entries(stored).filter(([key, amount]) => key !== 'canal' && amount > 0)),
      })),
      ...canals.flatMap(({ cardId }, index): ActionFlow[] => [
        { type: 'leaf', actionId: 'special-effect', sourceCard: cardId, params: { kind: 'set-counter', key: 'canal', value: 0 } },
        ...(index < buildable
          ? [{ type: 'leaf' as const, actionId: 'build-canals', sourceCard: cardId, actionContext: { exactCost: { max: 1 } } }]
          : []),
      ]),
    ],
  }
}

export const coveredSpaceRules = (
  spaceId: string,
  flow: ActionFlow,
  options: { collectsGoods?: boolean } = {},
): NonNullable<ActionSpaceCover['rules']> => {
  const execute: ActionDefinition['execute'] = () => ({ type: 'flow', flow })
  const { canBeExecutedByPlayer } = initializeFlowDerivedCanBeExecutedByPlayer({
    id: spaceId,
    nameKey: `actions.${spaceId}.name`,
    descriptionKey: `actions.${spaceId}.description`,
    roundAvailable: 1,
    gainPerRound: {},
    flow,
    canBeExecutedByPlayer: deriveCanBeExecutedByFlow(),
    execute,
  }, getActionDefinition)
  return {
    flow,
    execute,
    canBeExecutedByPlayer,
    ...(options.collectsGoods
      ? { originalActionCondition: context => hasCollectableResources({ ...context, actionContext: undefined }) }
      : {}),
  }
}

export const millGoods = (good: MillGood) => ({ counters: ['food', good] })

export const millImpl = (
  cardId: string,
  { good, spaceId, listeners = [], ...cover }: { good: MillGood } & Omit<ActionSpaceCover, 'cardId'> & Pick<CardImpl, 'listeners'>,
): CardImpl => {
  const placement = registerPlacement(cardId, good, spaceId)
  registerActionSpaceCover({ cardId, spaceId, ...cover })
  return {
    prerequisiteCheck: player => openMillTiles(player).length > 0,
    effect: {
      id: cardId,
      onBuy: () => placement,
      onEndHarvestFieldPhase: (state, player) =>
        loadedMills(player)[0] === cardId ? unloadFlow(state, player) : undefined,
      computeBonusScore: (_state, player) => POINTS_BY_LEVEL[getMillLevel(player, cardId)] ?? 0,
    },
    listeners: [
      {
        id: `${cardId}-bonus`,
        cardIds: [cardId],
        scope: 'opponent',
        actionSpaces: [spaceId],
        phases: ['after'],
        mandatory: true,
        requiresNewPlacement: true,
        handler: ({ ownerPlayer }) => {
          const bonus = ownerPlayer && bonusFlow(ownerPlayer, cardId, good)
          return bonus ? { sourceCard: cardId, flow: { ...bonus, targetPlayerId: ownerPlayer.id } } : undefined
        },
      },
      ...listeners,
    ],
  }
}
