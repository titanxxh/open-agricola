import { definePlayerActionCard } from '../card-source'
import { registerPlayerActionSpace, createPlayerActionSpaces, definePlayerActionSpaceFlow } from '../player-action-space'
import type { CardImpl } from '../registry'
import { bonusVpLeaf, gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H039_Tavern'

registerPlayerActionSpace({
  cardId: CARD_ID,
  access: 'all',
  createDefinition: ownerId => definePlayerActionSpaceFlow({
    id: CARD_ID,
    nameKey: 'cards.H039_Tavern.name',
    descriptionKey: `cardFaces.${CARD_ID}.description`,
    canBeExecutedByPlayer: () => true,
    flowFactory: ({ player }) => player.id === ownerId
      ? { type: 'xor', children: [gainLeaf(CARD_ID, { food: 3 }), bonusVpLeaf(CARD_ID, 2)] }
      : gainLeaf(CARD_ID, { food: 3 }),
  }),
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: state => {
      for (const space of createPlayerActionSpaces(state)) {
        if (!state.actionSpaces.some(entry => entry.id === space.id)) state.actionSpaces.push(space)
      }
    },
  },
} satisfies CardImpl

export const H039_Tavern = definePlayerActionCard({
  meta: {
    id: "H039_Tavern",
    name: "Tavern",
    deck: "H",
    number: 39,
    playerActionCardType: 'minor',
    category: "POINTS_PROVIDER",
    desc: ["This card is an action space for all. A player who uses it gets 3 <FOOD>. If you use it, you get your choice of 3 <FOOD> or 2 <SCORE>."],
    cost: { wood: 2, stone: 1 },
    vp: 2,
    extraVp: true,
    implemented: true,
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})
