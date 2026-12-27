import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { GameState, PlayerState } from '../../contract/types'
import { CardPurchasePayment } from '../../actions/payment'
import { getMajorCard } from '../major'
import { getAvailableMajorImprovementIds } from '../major/supply'
import { COOKING_HEARTH_IDS, FIREPLACE_IDS } from '../helpers/major-copies'

const CARD_ID = 'F027_Heatwave'
const PURCHASES = [...FIREPLACE_IDS, ...COOKING_HEARTH_IDS]

const hasTarget = (state: GameState, player: PlayerState) => {
  const supply = new Set(getAvailableMajorImprovementIds(state))
  return FIREPLACE_IDS.some(id => supply.has(id)) || COOKING_HEARTH_IDS.some(id => supply.has(id)
    && CardPurchasePayment.getPlayedCards(player, getMajorCard(id)?.cost ?? null).length > 0)
}

const cardImpl = {
  prerequisiteCheck: (player, state) => !!state && player.houseType !== 'wood' && hasTarget(state, player),
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf',
      actionId: 'improvement',
      sourceCard: CARD_ID,
      params: { allowedPurchases: PURCHASES, returnOnlyPurchases: COOKING_HEARTH_IDS },
      actionContext: { types: ['major'], trueAction: false, exactCost: {} },
    }),
  },
  reaches: PURCHASES,
} satisfies CardImpl

export const F027_Heatwave = defineMinorCard({
  meta: {
    id: "F027_Heatwave",
    name: "Heatwave",
    deck: "F",
    number: 27,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately build a Fireplace at no additional cost or upgrade a Fireplace to a Cooking Hearth."],
    cost: { stone: 1 },
    prerequisite: "Clay or Stone House",
    implemented: true,
  },
  impl: cardImpl,
})

export const F027_Heatwave_impl = F027_Heatwave.impl
