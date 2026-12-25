import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { countNewFenceEdges } from '../helpers/fence-events'
import { isCardFlagged } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H166_Farmer'

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['fence'], phases: ['after'], mandatory: true, requiresTrueAction: true,
    handler: ctx => {
      if (countNewFenceEdges(ctx) < 3) return
      if (isCardFlagged(ctx.player, CARD_ID)) return { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, { cattle: 1 }) }
      return { sourceCard: CARD_ID, flow: { type: 'seq', children: [
        { type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', params: { kind: 'set-flag', flag: true } },
        gainLeaf(CARD_ID, { boar: 1 }),
      ] } }
    },
  }],
} satisfies CardImpl

export const H166_Farmer = defineOccupationCard({
  meta: {
    id: "H166_Farmer",
    name: "Farmer",
    deck: "H",
    number: 166,
    category: "LIVESTOCK_PROVIDER",
    desc: ["The next time you build at least 3 <FENCE> during a __Build Fences__ action, you also get 1 <PIG>. Each time after that, you get 1 <CATTLE> instead of the <PIG>."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H166_Farmer_impl = H166_Farmer.impl
