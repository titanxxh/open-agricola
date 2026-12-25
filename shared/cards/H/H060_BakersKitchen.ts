import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { isImprovementPledged } from '../../domain/pledged-improvement'
import { getPlayedCardDefinitions } from '../helpers/card-type'
import { majorCopyLabel } from '../helpers/major-copies'

const CARD_ID = 'H060_BakersKitchen'

const returnableOvens = (player: PlayerState) => getPlayedCardDefinitions(player)
  .filter(card => card.ovenIdentity === true && !isImprovementPledged(player, card.id)).map(card => card.id)

const cardImpl = {
  prerequisiteCheck: player => returnableOvens(player).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: (_, player) => {
      const returns: ActionFlow[] = returnableOvens(player).map(cardId => ({
        type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
        choiceLabelKey: 'ui.interactionUseCard', choiceLabelParams: { card: majorCopyLabel(cardId) },
        params: { kind: 'return-card-to-board', cardId },
      }))
      if (!returns.length) return
      return { type: 'seq', children: [
        returns.length === 1 ? returns[0]! : { type: 'xor', promptKey: 'ui.interactionSmallPottersOvenReturn', children: returns },
        { type: 'leaf', actionId: 'bake-bread', sourceCard: CARD_ID, optional: true },
      ] }
    },
  },
} satisfies CardImpl

export const H060_BakersKitchen = defineMinorCard({
  meta: {
    id: "H060_BakersKitchen",
    name: "Baker’s Kitchen",
    deck: "H",
    number: 60,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW-2X> 5 <FOOD>",
      "When you play this card, you can immediately take a __Bake Bread__ action.",
    ],
    cost: { stone: 2 },
    vp: 4,
    prerequisite: "Return any Oven",
    isBaking: true,
    exchanges: [{ from: { grain: 1 }, to: { food: 5 }, max: 2, triggers: ['bake-bread'] }],
    implemented: true,
  },
  impl: cardImpl,
})
