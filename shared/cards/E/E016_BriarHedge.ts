import { defineMinorCard } from '../card-source'
import { isFarmyardBorderEdge } from '../../domain/farm'
import { resolveBuildPlayers } from '../../actions/helpers/build-players'
import { getAssignedAnimalsByType } from '../../domain/animals'
import type { CardImpl } from '../registry'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'

const CARD_ID = 'E016_BriarHedge'
const E16FenceListener: CardListenerRegistration = {
  id: 'E16-fence-discount',
  fenceCostVariesBy: 'edge',
  cardIds: [CARD_ID],
  phases: ['computeCosts' as ActionHookPhase],
  actions: ['fence'],
  handler: (ctx: CardListenerContext): ActionHookResult | void => {
    const farm = resolveBuildPlayers(ctx)?.farmOwner
    if (!farm) return
    const params = ctx.params as { newFenceEdges?: string[] } | undefined
    const borderCount = (params?.newFenceEdges ?? []).filter(edge => isFarmyardBorderEdge(farm, edge)).length
    const costs = { wood: borderCount === 0 ? 0 : -borderCount }
    return { costs, costAttribution: [{ sourceCard: CARD_ID, costs }] }
  },
}

const cardImpl = {
  prerequisiteCheck: (player, state) => {
    const totals = getAssignedAnimalsByType(player, state)
    return totals.sheep >= 1 && totals.boar >= 1 && totals.cattle >= 1
  },
  listeners: [E16FenceListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E016_BriarHedge = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Briar Hedge',
    deck: 'E',
    number: 16,
    desc: ['You do not need to pay <WOOD> for <FENCE> that you build on the edge of your farmyard board.'],
    cost: {},
    prerequisite: '1 Animal of Each Type',
    category: 'FARM_PLANNER',
  },
  impl: cardImpl,
})

export const E016_BriarHedge_impl = E016_BriarHedge.impl
