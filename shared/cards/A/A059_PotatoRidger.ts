import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { getReapedCropAmount, isHarvestReap } from '../../actions/helpers/reap-listener'
import { gainLeaf, payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'A059_PotatoRidger'

const vegetableTrade = (player: PlayerState): ActionFlow | undefined => {
  if (player.resources.vegetable < 3) return
  return {
    type: 'seq',
    optional: player.resources.vegetable < 4,
    children: [
      payLeaf({ cardId: CARD_ID, cost: { vegetable: 1 } }),
      gainLeaf(CARD_ID, { food: 6 }),
    ],
  }
}

const reapOutsideHarvest: CardListenerRegistration = {
  id: CARD_ID + '-reap-outside-harvest',
  cardIds: [CARD_ID],
  actions: ['reap'],
  phases: ['after'],
  mandatory: true,
  handler: context => {
    if (isHarvestReap(context) || getReapedCropAmount(context, 'vegetable') <= 0) return
    const flow = vegetableTrade(context.player)
    if (flow) return { flow, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [reapOutsideHarvest],
  effect: {
    id: CARD_ID,
    onAfterReap: (state, player) => {
      if ((state.harvestReapSummary?.[player.id]?.resources.vegetable ?? 0) <= 0) return
      return vegetableTrade(player)
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A059_PotatoRidger = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Potato Ridger',
    deck: 'A',
    number: 59,
    category: 'FOOD_PROVIDER',
    desc: ['Each time after you harvest 1+ <VEGETABLE>, if you then have 3+ <VEGETABLE> in your supply, you can turn exactly 1 <VEGETABLE> into 6 <FOOD>. With 4+ <VEGETABLE>, you must do so.'],
    cost: { wood: 1 },
  },
  impl: cardImpl,
})

export const A059_PotatoRidger_impl = A059_PotatoRidger.impl
