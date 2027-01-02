import { defineMinorCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import type { CardListenerRegistration } from '../card-listeners'
import { isWoodAccumulationSpace } from '../helpers/action-space-categories'
import { bonusVpLeaf, gainLeaf, returnToSpaceLeaf } from '../helpers/pay-gain-node'
import { isUsedThisRound, markUsedThisRoundLeaf } from '../helpers/round-token'
import type { CardImpl } from '../registry'

const CARD_ID = 'W125_LoggingCanal'
const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const

const reward = (canals: number): ActionFlow => {
  if (canals >= 12) return bonusVpLeaf(CARD_ID)
  if (canals >= 8) return { type: 'xor', children: BUILDING_RESOURCES.map(good => gainLeaf(CARD_ID, { [good]: 1 })) }
  return gainLeaf(CARD_ID, { food: 1 })
}

const listener: CardListenerRegistration = {
  id: 'W125-logging-canal-after-wood-space',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: 'all',
  handler: ({ state, player, space }) => {
    const canals = player.canals?.length ?? 0
    if (!isWoodAccumulationSpace(space) || canals < 4 || player.resources.wood < 1 || isUsedThisRound(state, player, CARD_ID)) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [
          returnToSpaceLeaf({ cardId: CARD_ID, targetSpaceId: space.id, cost: { wood: 1 } }),
          markUsedThisRoundLeaf(state, CARD_ID),
          reward(canals),
        ],
      },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W125_LoggingCanal = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Logging Canal",
    deck: "W",
    number: 125,
    category: "GOODS_PROVIDER",
    desc: ["Once per Round, when you use a <WOOD> accumulation space while having 4/8/12 or more Canal tokens in your Farmyard, you can pay 1 <WOOD> to get 1 <FOOD>/1 Building Resource of your choice/1 <SCORE>. If you do, place the <WOOD> on the accumulation space."],
    cost: { clay: 1 },
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W125_LoggingCanal_impl = W125_LoggingCanal.impl
