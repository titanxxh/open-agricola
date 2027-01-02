import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getFarmyardFields } from '../helpers/card-field'
import { canStartAfterFee } from '../helpers/granted-action'
import { payThenActionFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W088_ExpansionDitches'

const buildCanals = (count: number) => ({
  actionId: 'build-canals', actionContext: { exactCost: { max: count }, minSelections: count },
})

const listener: CardListenerRegistration = {
  id: 'W088-expansion-ditches-before-seeds',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['grain-seeds', 'vegetable-seeds'],
  handler: ({ state, player, space, actionHooks }) => {
    const count = space.id === 'grain-seeds' ? 1 : 2
    const fee = { food: count }
    const canals = buildCanals(count)
    if (!canStartAfterFee({ cardId: CARD_ID, fee, ...canals }, state, player, actionHooks)) return
    return payThenActionFlow({ cardId: CARD_ID, cost: fee, action: { type: 'leaf', ...canals, sourceCard: CARD_ID } })
  },
}

const cardImpl = {
  prerequisiteCheck: player => getFarmyardFields(player).length >= 2,
  listeners: [listener, {
    id: 'W088-expansion-ditches-payment', cardIds: [CARD_ID], actions: ['pay'], phases: ['isDoable'],
    handler: ({ state, player, sourceCard, params, actionHooks }) => {
      if (sourceCard !== CARD_ID || typeof params?.food !== 'number') return
      const action = { cardId: CARD_ID, fee: { food: params.food }, ...buildCanals(params.food) }
      if (!canStartAfterFee(action, state, player, actionHooks)) return { doable: false }
    },
  }],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W088_ExpansionDitches = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Expansion Ditches",
    deck: "W",
    number: 88,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Grain/Vegetable Seeds__ action space, you can pay 1 <FOOD>/2 <FOOD> to build 1 Canal per <FOOD> paid at no additional cost."],
    cost: { food: 1 },
    prerequisite: "2 Field tiles",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W088_ExpansionDitches_impl = W088_ExpansionDitches.impl
