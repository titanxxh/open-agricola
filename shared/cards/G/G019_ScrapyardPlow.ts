import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { plowAction } from '../../actions/effects/plow'
import { registerHandDiscard } from '../helpers/hand-discard'

const CARD_ID = 'G019_ScrapyardPlow'
const { canDiscard, discardLeaf } = registerHandDiscard(CARD_ID, ['minor'])

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: ['farmland', 'cultivation'], phases: ['before'],
    handler: ({ state, player, actionHooks }) => {
      if (!canDiscard(player) || !plowAction.canBeExecutedByPlayer(state, player, { actionHooks })) return
      return { sourceCard: CARD_ID, flow: { type: 'seq', optional: true, children: [
        discardLeaf(), { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID },
      ] } }
    },
  }],
} satisfies CardImpl

export const G019_ScrapyardPlow = defineMinorCard({
  meta: {
    id: "G019_ScrapyardPlow",
    name: "Scrapyard Plow",
    deck: "G",
    number: 19,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Farmland__ or __Cultivation__ action space, you can remove 1 Minor Improvement in your hand from play to plow 1 additional <FIELD>."],
    cost: { wood: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: true,
  },
  impl: cardImpl,
})
