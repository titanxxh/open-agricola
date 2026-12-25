import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isTravelingPlayersSpaceId } from '../helpers/action-space-categories'
import { getCardStack } from '../helpers/card-state'
import type { CardImpl } from '../registry'

const CARD_ID = 'F105_FoodConnoisseur'
const PILE = ['clay', 'vegetable', 'stone', 'grain', 'wood', 'reed'] as const

const listener: CardListenerRegistration = {
  id: 'F105-food-connoisseur-before-food-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ player, space }) => {
    if (space.id !== 'day-laborer' && space.id !== 'fishing' && !isTravelingPlayersSpaceId(space.id)) return
    if (getCardStack(player, CARD_ID).length === 0) return
    return { flow: { type: 'leaf', actionId: 'pop-card-stack', sourceCard: CARD_ID }, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'seq',
      children: PILE.map(item => ({ type: 'leaf', actionId: 'push-to-card-stack', sourceCard: CARD_ID, params: { item } })),
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F105_FoodConnoisseur = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Food Connoisseur",
    deck: "F",
    number: 105,
    category: "GOODS_PROVIDER",
    desc: ["Pile (from bottom to top) 1 <CLAY>, 1 <VEGETABLE>, 1 <STONE>, 1 <GRAIN>, 1 <WOOD>, and 1 <REED> on this card. Each time you use the __Day Laborer__, __Fishing__, or __Traveling Players__ action space, you also get the top Good from the pile."],
    cost: {},
    players: "1+",
  },
  presentation: { stack: true },
  impl: cardImpl,
})

export const F105_FoodConnoisseur_impl = F105_FoodConnoisseur.impl
