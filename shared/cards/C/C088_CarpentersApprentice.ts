import { resolveBuildPlayers } from '../../actions/helpers/build-players'
import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { Trade } from '../../contract/types'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { getOwnOrdinaryFenceCount } from '../../domain/fence-segments'
import { getOwnOrdinaryFenceBuildLimit } from '../../domain/supply-tokens'
import { getStableCountForCards } from '../../domain/stables'
import type { CardImpl } from '../registry'
import { constructUnitDiscountTrade, constructedRoomMaterial } from '../helpers/construct-cost'

const CARD_ID = 'C088_CarpentersApprentice'
const constructCostListener: CardListenerRegistration = {
  id: 'C88-carpenters-apprentice-costs-construct',
  cardIds: [CARD_ID],
  phases: ['computeCosts' as ActionHookPhase],
  actions: ['construct'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (constructedRoomMaterial(context) !== 'wood') return
    return { trades: [constructUnitDiscountTrade(CARD_ID, { wood: 2 })] }
  },
}

const stablesCostListener: CardListenerRegistration = {
  id: 'C88-carpenters-apprentice-costs-stables',
  cardIds: [CARD_ID],
  phases: ['computeCosts' as ActionHookPhase],
  actions: ['stables'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const totalBuilt = typeof context.params?.stableCount === 'number'
      ? context.params.stableCount
      : 0
    if (totalBuilt <= 0) return
    const unitCost = context.params?.stableUnitCost as Partial<Record<'wood', number>> | undefined
    if ((unitCost?.wood ?? 0) <= 0) return
    const build = resolveBuildPlayers(context)
    if (!build) return
    const before = getStableCountForCards(build.farmOwner)
    const after = before + totalBuilt
    let discounted = 0
    if (before < 3 && after >= 3) discounted += 1
    if (before < 4 && after >= 4) discounted += 1
    if (discounted <= 0) return
    const trade: Trade = {
      from: {},
      to: { wood: 1 },
      scope: 'unit',
      max: 1,
      groupId: `${CARD_ID}:stables`,
      groupMin: discounted,
      groupMax: discounted,
      source: CARD_ID,
      sourceId: CARD_ID,
    }
    return { trades: [trade] }
  },
}

const fenceCostListener: CardListenerRegistration = {
  id: 'C88-carpenters-apprentice-costs-fence',
  fenceCostVariesBy: 'count',
  cardIds: [CARD_ID],
  phases: ['computeCosts' as ActionHookPhase],
  actions: ['fence'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const newFenceEdges = context.params?.newFenceEdges as string[] | undefined
    const buildingNow = newFenceEdges?.length ?? 0
    if (buildingNow <= 0) return
    const build = resolveBuildPlayers(context)
    if (!build) return
    const before = getOwnOrdinaryFenceCount(build.farmOwner)
    const buildLimit = getOwnOrdinaryFenceBuildLimit(build.farmOwner)
    const start = before + 1
    const end = before + buildingNow
    const free = Math.max(0, Math.min(end, buildLimit) - Math.max(start, 13) + 1)
    if (free <= 0) return
    const costs = { wood: -free }
    return { costs, costAttribution: [{ sourceCard: CARD_ID, costs }] }
  },
}

const cardImpl = {
  listeners: [constructCostListener, stablesCostListener, fenceCostListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C088_CarpentersApprentice = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Carpenter's Apprentice",
    deck: "C",
    number: 88,
    category: "FARM_PLANNER",
    desc: ["<WOOD> rooms cost you 2 <WOOD> less. Your 3rd and 4th <STABLE> each cost you 1 <WOOD> less. Your 13th to 15th <FENCE> each cost you nothing."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const C088_CarpentersApprentice_impl = C088_CarpentersApprentice.impl
