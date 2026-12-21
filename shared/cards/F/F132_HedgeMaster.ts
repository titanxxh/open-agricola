import { defineOccupationCard } from '../card-source'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import { countNewFenceEdges } from '../helpers/fence-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'F132_HedgeMaster'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'fence', sourceCard: CARD_ID, optional: true }),
  },
  listeners: [
    {
      id: 'F132-hedge-master-after-fence',
      cardIds: [CARD_ID],
      actions: ['fence'],
      phases: ['after'],
      handler: (context) =>
        countNewFenceEdges(context) > 0
          ? { sourceCard: CARD_ID, flow: bonusVpLeaf(CARD_ID) }
          : undefined,
    },
  ],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F132_HedgeMaster = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Hedge Master",
    deck: "F",
    number: 132,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, you can immediately take a __Build Fences__ action. Each time you build 1 or more <FENCE>, you get 1 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
  },
  impl: cardImpl,
})

export const F132_HedgeMaster_impl = F132_HedgeMaster.impl
