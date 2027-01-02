import { defineMinorCard } from '../card-source'
import { CROPS } from '../../contract/field-crops'
import type { ActionFlow } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W121_NeighborlyBarter'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: ({ players }, player) => {
      const seat = players.findIndex(({ id }) => id === player.id)
      const right = players.at(seat - 1)!
      const children = [...CROPS, 'cider'].map((good): ActionFlow => {
        const mine = gainLeaf(CARD_ID, { [good]: 1 })
        if (right.id === player.id) return mine
        const theirs: ActionFlow = good === 'cider'
          ? { type: 'xor', targetPlayerId: right.id, children: CROPS.map(crop => gainLeaf(CARD_ID, { [crop]: 1 })) }
          : { ...gainLeaf(CARD_ID, { cider: 1 }), targetPlayerId: right.id }
        return { type: 'seq', choiceLabelKey: `resources.${good}`, children: [mine, theirs] }
      })
      return { type: 'xor', children }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W121_NeighborlyBarter = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Neighborly Barter",
    deck: "W",
    number: 121,
    category: "GOODS_PROVIDER",
    desc: ["Immediately choose to get 1 Crop of your choice or 1 <CIDER>. The player on your right gets the other option."],
    cost: {},
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W121_NeighborlyBarter_impl = W121_NeighborlyBarter.impl
