import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'G008_EducatedSheep'

const pick = (first?: string): ActionFlow => {
  const options: Record<string, ActionFlow> = {
    grain: gainLeaf(CARD_ID, { grain: 1 }),
    food: gainLeaf(CARD_ID, { food: 2 }),
    stable: { type: 'leaf', sourceCard: CARD_ID, actionId: 'stables', actionContext: { trueAction: false, max: 1, exactCost: { wood: 1, max: 1 } } },
    material: { type: 'xor', children: ['wood', 'clay', 'reed', 'stone'].map(key => gainLeaf(CARD_ID, { [key]: 1 })) },
  }
  return {
    type: 'xor',
    children: Object.entries(options).filter(([key]) => key !== first).map(([key, action]) => first
      ? action : { type: 'seq', children: [action, pick(key)] }),
  }
}

const cardImpl = { effect: { id: CARD_ID, onBuy: () => pick() } } satisfies CardImpl

export const G008_EducatedSheep = defineMinorCard({
  meta: {
    id: "G008_EducatedSheep",
    name: "Educated Sheep",
    deck: "G",
    number: 8,
    category: "GOODS_PROVIDER",
    desc: [
      "Immediately choose two different options in any order:",
      "• 1 <GRAIN>",
      "• 2 <FOOD>",
      "• 1 <WOOD> <ARROW-1X> 1 <STABLE>",
      "• 1 <WOOD>/<CLAY>/<REED>/<STONE>",
    ],
    cost: { sheep: 1 },
    passing: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const G008_EducatedSheep_impl = G008_EducatedSheep.impl
