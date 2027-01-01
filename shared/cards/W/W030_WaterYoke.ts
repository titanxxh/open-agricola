import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { canStartAfterFee } from '../helpers/granted-action'
import { payLeaf } from '../helpers/pay-gain-node'
import { spaceEffectsFlow } from '../helpers/space-effects'
import type { CardImpl } from '../registry'

const CARD_ID = 'W030_WaterYoke'
const FEE = { food: 1 }

const listener: CardListenerRegistration = {
  id: 'W030-water-yoke-before-fruit-utilization',
  cardIds: [CARD_ID],
  phases: ['before'],
  beforeAdmission: 'triggerOnly',
  actionSpaces: ['fruit-utilization'],
  handler: ({ state, player, actionHooks }) => {
    const effects = spaceEffectsFlow(CARD_ID, state, 'irrigation')
    const canals = effects?.type === 'seq' ? effects.children[0] : undefined
    if (!effects || canals?.type !== 'leaf') return
    const { actionId, actionContext } = canals
    if (!canStartAfterFee({ cardId: CARD_ID, fee: FEE, actionId, actionContext }, state, player, actionHooks)) return
    return {
      sourceCard: CARD_ID,
      flow: { type: 'seq', optional: true, children: [payLeaf({ cardId: CARD_ID, cost: FEE }), effects] },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W030_WaterYoke = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Water Yoke",
    deck: "W",
    number: 30,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately before each time you use the __Fruit Utilization__ action space, you can pay 1 <FOOD> to use the effects of the __Irrigation__ action space."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W030_WaterYoke_impl = W030_WaterYoke.impl
