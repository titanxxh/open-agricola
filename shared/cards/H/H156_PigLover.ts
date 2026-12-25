import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf, payGainFlow } from '../helpers/pay-gain-node'
import { getPastureSize } from '../../domain/pasture'

const CARD_ID = 'H156_PigLover'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const boar = player.pastures.filter(p => getPastureSize(p) >= 2).length
      const buy = payGainFlow({ cardId: CARD_ID, cost: { food: 2 }, gain: { grain: 1 } })
      if (!boar) return buy
      return { type: 'seq', children: [buy, gainLeaf(CARD_ID, { boar })] }
    },
  },
} satisfies CardImpl

export const H156_PigLover = defineOccupationCard({
  meta: {
    id: "H156_PigLover",
    name: "Pig Lover",
    deck: "H",
    number: 156,
    category: "GOODS_PROVIDER",
    desc: ["When you play this card, you can immediately buy 1 <GRAIN> for 2 <FOOD> and you get 1 <PIG> for each Pasture that you have covering at least 2 Farmyard spaces."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H156_PigLover_impl = H156_PigLover.impl
