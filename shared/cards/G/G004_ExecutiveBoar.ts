import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf, payGainActionFlow } from '../helpers/pay-gain-node'
import type { ActionFlow } from '../../contract/types'
import { canStartFencing } from '../../actions/effects/fencing'

const CARD_ID = 'G004_ExecutiveBoar'

const fenceContext = { trueAction: false, fencePolicy: {
  cancelPolicy: 'forbidCancel', segmentBounds: { total: { min: 1, max: 6 } }, costPolicy: { fence: { wood: 0 } },
} }

const pick = (canFence: boolean, first?: string): ActionFlow => {
  const options: Record<string, ActionFlow> = {
    vegetable: gainLeaf(CARD_ID, { vegetable: 1 }),
    food: gainLeaf(CARD_ID, { food: 3 }),
  }
  if (canFence) options.fence = payGainActionFlow({
    cardId: CARD_ID, cost: { wood: 4 }, followUp: [{
      type: 'leaf', actionId: 'fence', sourceCard: CARD_ID, actionContext: fenceContext,
    }],
  })
  options.grow = {
    type: 'leaf', actionId: 'family-growth', sourceCard: CARD_ID, actionContext: { trueAction: true },
  }
  return {
    type: 'xor',
    children: Object.entries(options).filter(([key]) => key !== first).map(([key, action]) => first
      ? action : { type: 'seq', children: [action, pick(canFence, key)] }),
  }
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (s, p, _payment, ctx) => pick(
      canStartFencing(ctx?.actionHooks, s, p, undefined, fenceContext, { sourceCard: CARD_ID })),
  },
} satisfies CardImpl

export const G004_ExecutiveBoar = defineMinorCard({
  meta: {
    id: "G004_ExecutiveBoar",
    name: "Executive Boar",
    deck: "G",
    number: 4,
    category: "ACTIONS_BOOSTER",
    desc: [
      "Immediately choose two different options in any order:",
      "• 1 <VEGETABLE>",
      "• 3 <FOOD>",
      "• 4 <WOOD> <ARROW-1X> 1-6 <FENCE>",
      "• __Family Growth with Room Only__ action",
    ],
    cost: { boar: 1 },
    passing: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const G004_ExecutiveBoar_impl = G004_ExecutiveBoar.impl
