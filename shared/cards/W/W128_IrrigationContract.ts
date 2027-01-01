import { defineMinorCard } from '../card-source'
import { parseImprovementChoice } from '../../actions/helpers/improvement-helpers'
import { isUseOfSpace } from '../../domain/space'
import type { CardListenerRegistration } from '../card-listeners'
import { getCardPrimaryType } from '../helpers/card-type'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W128_IrrigationContract'

const listener: CardListenerRegistration = {
  id: 'W128-irrigation-contract-after-minor',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['improvement'],
  mandatory: true,
  handler: ({ choice = '', player, actionContext }) => {
    if (!isUseOfSpace(actionContext, 'major-improvement')) return
    if (getCardPrimaryType(parseImprovementChoice(choice).id, player) !== 'minor') return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        children: [
          gainLeaf(CARD_ID, { food: 1 }),
          { type: 'leaf', actionId: 'build-canals', sourceCard: CARD_ID, optional: true, actionContext: { exactCost: { max: 1 } } },
        ],
      },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W128_IrrigationContract = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Irrigation Contract",
    deck: "W",
    number: 128,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Major Improvement__ action space to play a Minor Improvement, you immediately get 1 <FOOD> and you can also build 1 Canal at no cost."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "1 Major Improvement",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W128_IrrigationContract_impl = W128_IrrigationContract.impl
