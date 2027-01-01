import type {
  ActionDefinition, ActionExecutionResult, ActionFlow, ActionMutationContext, FarmTilePosition, GameState, Mill, PlayerState,
} from '../../contract/types'
import { harvestRounds } from '../../contract/state-constants'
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
import { readCardExtraData } from './card-state'

type MillGood = 'grain' | 'vegetable' | 'clay' | 'reed' | 'boar' | 'fruit' | 'cider' | 'canal'

const FOOD_BY_LEVEL = [0, 1, 2, 2, 3]
const POINTS_BY_LEVEL = [0, 0, 1, 1, 2]
const LEVEL_OF_SPECIAL_GOOD = 3
const EMPTIED_ROUND_KEY = 'emptiedInRound'

const storedGoods = (player: PlayerState, cardId: string): Record<string, number> =>
  player.cardStates?.[cardId]?.counters ?? {}

const isLoaded = (player: PlayerState, cardId: string): boolean =>
  Object.values(storedGoods(player, cardId)).some(amount => amount > 0)

const wasEmptiedThisHarvestCycle = (state: GameState, player: PlayerState, cardId: string): boolean => {
  const emptied = readCardExtraData<number>(player, cardId, EMPTIED_ROUND_KEY)
  return emptied !== undefined && !harvestRounds.some(round => round >= emptied && round < state.round)
}

const bonusFlow = (
  state: GameState, player: PlayerState, cardId: string, good: MillGood,
): Extract<ActionFlow, { type: 'leaf' }> | undefined => {
  const level = getMillLevel(player, cardId)
  if (level === 0 || isLoaded(player, cardId) || wasEmptiedThisHarvestCycle(state, player, cardId)) return undefined
  return {
    type: 'leaf',
    actionId: 'store-on-card',
    sourceCard: cardId,
    params: { food: FOOD_BY_LEVEL[level], ...(level >= LEVEL_OF_SPECIAL_GOOD ? { [good]: 1 } : {}) },
  }
}

const goodOfMill = new Map<string, MillGood>()

export const millBonusFlow = (state: GameState, player: PlayerState, cardId: string): ActionFlow | undefined => {
  const good = goodOfMill.get(cardId)
  return good && bonusFlow(state, player, cardId, good)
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
    const bonus = bonusFlow(state, player, cardId, good)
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

export const getLoadedMills = (player: PlayerState): Mill[] =>
  (player.mills ?? []).filter(({ cardId }) => isLoaded(player, cardId))

const unloadSteps = (state: GameState, player: PlayerState, mills: readonly Mill[]): ActionFlow[] => {
  const loads = mills.map(({ cardId }) => {
    const { canal = 0, ...goods } = storedGoods(player, cardId)
    return { cardId, canal, goods: Object.fromEntries(Object.entries(goods).filter(([, amount]) => amount > 0)) }
  })
  const canalMills = loads.filter(({ canal }) => canal > 0)
  const buildable = Math.min(
    canalMills.length,
    countCanalsLeftInSupply(state.players),
    getCanalEdgesInReach(player, canalMills.length).length,
  )
  return [
    ...canalMills.map(({ cardId }): ActionFlow => ({
      type: 'leaf', actionId: 'special-effect', sourceCard: cardId, params: { kind: 'set-counter', key: 'canal', value: 0 },
    })),
    ...loads.flatMap(({ cardId, goods }): ActionFlow[] => Object.keys(goods).length > 0
      ? [{ type: 'leaf', actionId: 'take-from-card', sourceCard: cardId, params: goods, actionContext: { upToStored: true } }]
      : []),
    ...canalMills.slice(0, buildable).map(({ cardId }): ActionFlow => ({
      type: 'leaf', actionId: 'build-canals', sourceCard: cardId, actionContext: { exactCost: { max: 1 } },
    })),
  ]
}

export const unloadMillsFlow = (state: GameState, player: PlayerState, mills: readonly Mill[]): ActionFlow => ({
  type: 'seq',
  children: [
    ...mills.map(({ cardId }): ActionFlow => ({
      type: 'leaf', actionId: 'special-effect', sourceCard: cardId,
      params: { kind: 'set-extra-data', key: EMPTIED_ROUND_KEY, value: state.round },
    })),
    ...unloadSteps(state, player, mills),
  ],
})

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
  goodOfMill.set(cardId, good)
  return {
    prerequisiteCheck: player => openMillTiles(player).length > 0,
    effect: {
      id: cardId,
      onBuy: () => placement,
      onEndHarvestFieldPhase: (state, player) => {
        const loaded = getLoadedMills(player)
        return loaded[0]?.cardId === cardId ? { type: 'seq', children: unloadSteps(state, player, loaded) } : undefined
      },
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
        handler: ({ state, ownerPlayer }) => {
          const bonus = ownerPlayer && bonusFlow(state, ownerPlayer, cardId, good)
          return bonus ? { sourceCard: cardId, flow: { ...bonus, targetPlayerId: ownerPlayer.id } } : undefined
        },
      },
      ...listeners,
    ],
  }
}
