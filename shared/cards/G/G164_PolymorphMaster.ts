import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'G164_PolymorphMaster'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const max = Math.min(6, player.resources.wood)
      if (max === 0) return
      return {
        type: 'xor',
        optional: true,
        children: Array.from({ length: max }, (_, index) => ({
          type: 'leaf',
          actionId: 'exchange',
          sourceCard: CARD_ID,
          actionContext: { directTrade: { from: { wood: index + 1 }, to: { sheep: index + 1 }, sourceId: CARD_ID } },
        })),
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G164_PolymorphMaster = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Polymorph Master",
    deck: "G",
    number: 164,
    category: "LIVESTOCK_PROVIDER",
    desc: ["When you play this card, you can immediately exchange up to 6 <WOOD> for 1 <SHEEP> each."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const G164_PolymorphMaster_impl = G164_PolymorphMaster.impl
