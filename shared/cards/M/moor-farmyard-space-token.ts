import { getActionNewlyUsedTiles, getActionTerrainOperations } from '../helpers/farmyard-events'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionFlow, FarmTilePosition, FarmyardSpaceState, Resource } from '../../contract/types'
import { positionKey } from '../../domain/farm'
import { getFarmyardSpaceStates } from '../../domain/farmyard-space-states'
import { hasClaimableFarmyardGoodsTokens } from '../../domain/farmyard-space-token-claims'
import { getOwnOrdinaryFenceReserveCount } from '../../domain/supply-tokens'
import { getUnusedTerrainTiles } from '../../moor/terrain-flow'
import type { MoorSpecialActionId } from '../../moor/types'

type ClearedSpaceTokenConfig = {
  cardId: string
  listenerId: string
  actions: MoorSpecialActionId[]
  kind: FarmyardSpaceState['kind']
  resources?: Partial<Resource>
  bonusVp?: number
  blocksPlacement?: boolean
  optional?: boolean
  consumeFence?: boolean
}

const specialEffectLeaf = (
  cardId: string,
  params: Record<string, unknown>,
): ActionFlow => ({
  type: 'leaf',
  actionId: 'special-effect',
  sourceCard: cardId,
  params,
})

const addStateFlow = (
  config: ClearedSpaceTokenConfig,
  tile: FarmTilePosition,
): ActionFlow => {
  const state: FarmyardSpaceState = {
    spaceKey: positionKey(tile),
    sourceCardId: config.cardId,
    kind: config.kind,
    ...(config.resources ? { resources: config.resources } : {}),
    ...(typeof config.bonusVp === 'number' ? { bonusVp: config.bonusVp } : {}),
    ...(config.blocksPlacement ? { blocksPlacement: true } : {}),
    ...(config.kind === 'farmyard-goods-token' ? { claimPolicy: 'when-no-longer-unused' as const } : {}),
  }
  const children = [
    ...(config.consumeFence ? [specialEffectLeaf(config.cardId, {
      kind: 'consume-supply-token',
      key: 'fence',
      amount: 1,
    })] : []),
    specialEffectLeaf(config.cardId, {
      kind: 'add-farmyard-space-state',
      state,
    }),
  ]
  return children.length === 1 ? children[0]! : { type: 'seq', children }
}

export const makeClearedSpaceTokenListener = (
  config: ClearedSpaceTokenConfig,
): CardListenerRegistration => ({
  id: config.listenerId,
  cardIds: [config.cardId],
  phases: ['after' as ActionHookPhase],
  actions: ['moor-action'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!context.moorAction || !config.actions.includes(context.moorAction.actionId)) return
    const player = context.ownerPlayer ?? context.player
    if (config.consumeFence && getOwnOrdinaryFenceReserveCount(player) <= 0) return
    const available = config.blocksPlacement ? new Set(getUnusedTerrainTiles(player).map(positionKey)) : undefined
    const tiles = getActionTerrainOperations(context).flatMap(event => event.playerId === player.id && event.operation === 'remove'
      ? event.changes.filter(change => change.before && !change.after && !change.fieldCreated).map(({ row, col }) => ({ row, col })) : [])
      .filter(tile => !available || available.has(positionKey(tile)))
    if (tiles.length === 0) return
    const children = tiles.map(tile => addStateFlow(config, tile))
    const flow: ActionFlow = children.length === 1 ? children[0]! : { type: 'seq', children }
    return {
      flow: config.optional ? { type: 'seq', optional: true, children: [flow] } : flow,
      sourceCard: config.cardId,
    }
  },
})

export const makeFarmyardGoodsClaimListener = (
  cardId: string,
): CardListenerRegistration => ({
  id: `${cardId}-claim-farmyard-goods-token`,
  cardIds: [cardId],
  phases: ['after' as ActionHookPhase],
  events: ['farm.spacesUsed'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const player = context.ownerPlayer ?? context.player
    const positions = getActionNewlyUsedTiles(context)
    if (!hasClaimableFarmyardGoodsTokens(player, cardId, positions)) return
    return {
      flow: { type: 'leaf', actionId: 'claim-farmyard-goods-tokens', sourceCard: cardId, params: { positions } },
      sourceCard: cardId,
    }
  },
})

export const farmyardSpaceBonus = (cardId: string) =>
  (_state: unknown, player: { farmyardSpaceStates?: FarmyardSpaceState[] }) =>
    getFarmyardSpaceStates(player)
      .filter((state) => state.sourceCardId === cardId)
      .reduce((sum, state) => sum + (state.bonusVp ?? 0), 0)
