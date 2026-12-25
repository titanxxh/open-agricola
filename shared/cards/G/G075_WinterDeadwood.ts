import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { bonusVpLeaf, gainLeaf, payGainActionFlow } from '../helpers/pay-gain-node'
import { isImprovementPledged } from '../../domain/pledged-improvement'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'G075_WinterDeadwood'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_, p) => {
      const children: ActionFlow[] = []
      if (p.resources.wood) children.push(payGainActionFlow({ cardId: CARD_ID, cost: { wood: 1 }, followUp: [bonusVpLeaf(CARD_ID)] }))
      if (!isImprovementPledged(p, CARD_ID)) children.push({
        type: 'seq', children: [
          gainLeaf(CARD_ID, { wood: 1 }),
          { type: 'leaf', actionId: 'pass-minor-card-to-left', sourceCard: CARD_ID, params: { cardId: CARD_ID } },
        ],
      })
      return children.length === 1 ? children[0] : { type: 'xor', children }
    },
  },
} satisfies CardImpl

export const G075_WinterDeadwood = defineMinorCard({
  meta: {
    id: "G075_WinterDeadwood",
    name: "Winter Deadwood",
    deck: "G",
    number: 75,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["When you play this card, you can either buy 1 <SCORE> for 1 <WOOD> or get 1 <WOOD> and pass this card to the player on your left who adds it to their hand."],
    cost: {},
    extraVp: true,
    implemented: true,
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const G075_WinterDeadwood_impl = G075_WinterDeadwood.impl
