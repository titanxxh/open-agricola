import { defineOccupationCard } from '../card-source'
import type { CardDefinition } from '../../contract/cards'
import type { PaymentResourceMap, PlayerState } from '../../contract/types'
import { collectCardDefinitionsAs } from '../helpers/card-type'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import type { CardImpl } from '../registry'

const CARD_ID = 'A169_OffSiter'
const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const
const printedBuildingResourceCost = (card: CardDefinition): number => {
  const rawCost = card.cost as PaymentResourceMap | { fee?: PaymentResourceMap } | undefined
  const cost: PaymentResourceMap | undefined = rawCost && 'fee' in rawCost ? rawCost.fee : rawCost
  if (!cost) return 0
  return BUILDING_RESOURCES.reduce((sum, resource) => sum + (cost[resource] ?? 0), 0)
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeExtraRoomCapacity: (player: PlayerState) => {
      if (readCardExtraData<boolean>(player, CARD_ID, 'thresholdReached')) return 1
      const reached =
        collectCardDefinitionsAs(player, 'major').reduce((sum, card) => sum + printedBuildingResourceCost(card), 0) >= 9
      if (reached) {
        writeCardExtraData(player, CARD_ID, 'thresholdReached', true)
        return 1
      }
      return 0
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A169_OffSiter = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Off-Siter',
    deck: 'A',
    number: 169,
    category: 'FARM_PLANNER',
    desc: ['Once the total printed building cost of all the major improvements you have is at least 9 building resources, this card provides room for 1 person for the rest of the game.'],
    cost: {},
    players: '5+',
  },
  impl: cardImpl,
})

export const A169_OffSiter_impl = A169_OffSiter.impl
