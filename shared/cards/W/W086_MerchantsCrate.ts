import { defineMinorCard } from '../card-source'
import { CROPS } from '../../contract/field-crops'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W086_MerchantsCrate'

const GOODS = ['wood', 'clay', 'reed', 'stone', ...CROPS] as const

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'xor', children: GOODS.map(good => gainLeaf(CARD_ID, { [good]: 1 })) }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W086_MerchantsCrate = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Merchant's Crate",
    deck: "W",
    number: 86,
    category: "GOODS_PROVIDER",
    desc: ["When you play this card, you immediately get 1 Building Resource or Crop of your choice."],
    cost: { cider: 1 },
    vp: 1,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W086_MerchantsCrate_impl = W086_MerchantsCrate.impl
