import { defineOccupationCard } from '../card-source'
import type { PlayerState } from '../../contract/types'
import { goodsForState } from '../helpers/goods'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G118_PrimitiveMan'
const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const

const hasNoImprovement = (player: PlayerState) => player.improvements.length + player.minorPlayed.length === 0

const cardImpl = {
  effect: {
    id: CARD_ID,
    stageEligibility: { onRoundStart: (_state, player) => hasNoImprovement(player) },
    onRoundStart: (state, player, ctx) => {
      if (!ctx?.roundPreparation && !hasNoImprovement(player)) return
      if (state.round <= 5) return gainLeaf(CARD_ID, { wood: 1 })
      const goods = state.round <= 9 ? BUILDING_RESOURCES : goodsForState(state)
      return { type: 'xor', children: goods.map(good => gainLeaf(CARD_ID, { [good]: 1 })) }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G118_PrimitiveMan = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Primitive Man",
    deck: "G",
    number: 118,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the start of Rounds 1-5/6-9/10-14, if you have no Improvements in front of you, you get 1 <WOOD>/Building Resource/Good of your choice."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G118_PrimitiveMan_impl = G118_PrimitiveMan.impl
