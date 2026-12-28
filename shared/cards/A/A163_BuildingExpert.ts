import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import { RESOURCE_MARKET_SPACE_IDS } from '../helpers/action-space-categories'
import { getSpaceUsePersonPlacementOrdinal } from '../helpers/round-placement'
import { readActionSnapshotExtraData } from '../helpers/action-snapshot'
import type { CardImpl } from '../registry'

const CARD_ID = 'A163_BuildingExpert'
type ResourceKey = 'wood' | 'clay' | 'reed' | 'stone'

const PLACEMENT_TO_RESOURCE: Record<number, ResourceKey> = {
  1: 'wood',
  2: 'clay',
  3: 'reed',
  4: 'stone',
  5: 'stone',
}

const listener: CardListenerRegistration = {
  id: 'A163-building-expert-before-place-farmer',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: [...RESOURCE_MARKET_SPACE_IDS],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const actionContext = context.actionContext ?? (context.actionSpaceUse?.newPlacement
      ? { placedWorkerId: readActionSnapshotExtraData<string>(context.player, 'placedWorkerId') }
      : undefined)
    const placed = getSpaceUsePersonPlacementOrdinal(context.player, actionContext)
    if (placed === undefined) return
    const resource = PLACEMENT_TO_RESOURCE[placed]
    if (!resource) return
    return { flow: gainLeaf(CARD_ID, { [resource]: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A163_BuildingExpert = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Building Expert',
    deck: 'A',
    number: 163,
    category: 'BUILDING_RESOURCE_PROVIDER',
    desc: ['Each time you use the __Resource Market__ action space with the 1st/2nd/3rd/4th/5th person you place, you also get 1 <WOOD>/<CLAY>/<REED>/<STONE>/<STONE>.'],
    cost: {},
    players: '4+',
  },
  impl: cardImpl,
})

export const A163_BuildingExpert_impl = A163_BuildingExpert.impl
