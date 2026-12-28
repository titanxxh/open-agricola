import { defineMinorCard } from '../card-source'
import { readCardExtraData } from '../helpers/card-state'
import { canStartGrantedAction } from '../helpers/granted-action'
import type { CardImpl } from '../registry'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookRegistry, ActionHookResult } from '../../actions/hooks'
import type { ActionFlow, FarmTilePosition, GameState, PlayerState } from '../../contract/types'
import { getFarmyardFields } from '../helpers/card-field'

const CARD_ID = 'C016_FieldFences'
const FLAG_KEY = 'c16Active'

const fieldEdgeIds = (fields: FarmTilePosition[]): Set<string> => {
  const edges = new Set<string>()
  for (const tile of fields) {
    edges.add(`H-${tile.row}-${tile.col}`)
    edges.add(`H-${tile.row + 1}-${tile.col}`)
    edges.add(`V-${tile.row}-${tile.col}`)
    edges.add(`V-${tile.row}-${tile.col + 1}`)
  }
  return edges
}

const isC16Active = (player: PlayerState): boolean =>
  readCardExtraData<boolean>(player, CARD_ID, FLAG_KEY) === true

const setFlagFlow = (value: boolean): ActionFlow => ({
  type: 'leaf',
  actionId: 'special-effect',
  sourceCard: CARD_ID,
  params: { kind: 'set-extra-data', key: FLAG_KEY, value },
})

const canFenceWithDiscount = (state: GameState, player: PlayerState, actionHooks: ActionHookRegistry | undefined): boolean => {
  const cardState = player.cardStates?.[CARD_ID]
  const previewPlayer: PlayerState = {
    ...player,
    cardStates: { ...player.cardStates, [CARD_ID]: { ...cardState, extraData: { ...cardState?.extraData, [FLAG_KEY]: true } } },
  }
  const preview: GameState = { ...state, players: state.players.map((candidate) => candidate.id === player.id ? previewPlayer : candidate) }
  return canStartGrantedAction({ cardId: CARD_ID, actionId: 'fence' }, preview, previewPlayer, actionHooks)
}

const C16FenceListener: CardListenerRegistration = {
  id: 'C16-fence-discount',
  monotoneFenceCost: true,
  cardIds: [CARD_ID],
  phases: ['computeCosts' as ActionHookPhase],
  actions: ['fence'],
  handler: (ctx: CardListenerContext): ActionHookResult | void => {
    if (!isC16Active(ctx.player)) return
    const farm = ctx.player
    const fieldEdges = fieldEdgeIds(getFarmyardFields(farm).map(({ row, col }) => ({ row, col })))
    const params = ctx.params as { newFenceEdges?: string[] } | undefined
    const newFenceEdges = params?.newFenceEdges
    if (newFenceEdges === undefined) {
      const built = new Set((farm.fenceSegments ?? []).map((s) => s.edge))
      let n = 0
      for (const edge of fieldEdges) if (!built.has(edge)) n += 1
      const costs = { wood: -n }
      return { costs, costAttribution: [{ sourceCard: CARD_ID, costs }] }
    }
    const costs = { wood: -newFenceEdges.filter((e) => fieldEdges.has(e)).length }
    return { costs, costAttribution: [{ sourceCard: CARD_ID, costs }] }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player, _payment, context) => {
      if (!canFenceWithDiscount(state, player, context?.actionHooks)) return
      return {
        type: 'seq' as const,
        optional: true,
        children: [
          setFlagFlow(true),
          { type: 'leaf' as const, actionId: 'fence', sourceCard: CARD_ID },
          setFlagFlow(false),
        ],
      }
    },
  },
  listeners: [C16FenceListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C016_FieldFences = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Field Fences',
    deck: 'C',
    number: 16,
    category: 'FARM_PLANNER',
    desc: ['You can immediately take a __Build Fences__ action, during which you do not have to pay <WOOD> for <FENCE> that you build next to <FIELD> tiles.'],
    cost: { food: 2 },
  },
  impl: cardImpl,
})

export const C016_FieldFences_impl = C016_FieldFences.impl
