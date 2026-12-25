import { defineOccupationCard } from '../card-source'
import { getFarmyardFields } from '../helpers/card-field'
import { getCardStack } from '../helpers/card-state'
import type { CardImpl } from '../registry'

const CARD_ID = 'G156_ExperiencedFarmer'
const PILE = ['cattle', 'cattle', 'boar', 'sheep', 'vegetable', 'grain'] as const

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'seq',
      children: PILE.map(item => ({ type: 'leaf', actionId: 'push-to-card-stack', sourceCard: CARD_ID, params: { item } })),
    }),
    onStartHarvest: (state, player) => {
      if (getCardStack(player, CARD_ID).length === 0) return
      const fields = getFarmyardFields(player).length
      if (state.players.some(other => other.id !== player.id && getFarmyardFields(other).length >= fields)) return
      return { type: 'leaf', actionId: 'pop-card-stack', sourceCard: CARD_ID }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G156_ExperiencedFarmer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Experienced Farmer",
    deck: "G",
    number: 156,
    category: "GOODS_PROVIDER",
    desc: ["Pile (from bottom to top) 1 <CATTLE>, 1 <CATTLE>, 1 <PIG>, 1 <SHEEP>, 1 <VEGETABLE>, 1 <GRAIN> on this card. Each Harvest, if you alone have the most <FIELD> tiles, you get the top Good."],
    cost: {},
    players: "4+",
  },
  presentation: { stack: true },
  impl: cardImpl,
})

export const G156_ExperiencedFarmer_impl = G156_ExperiencedFarmer.impl
