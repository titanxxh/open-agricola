import { definePlayerActionCard } from '../card-source'
import { registerPlayerActionSpace, createPlayerActionSpaces, definePlayerActionSpaceFlow } from '../player-action-space'
import type { CardImpl } from '../registry'
import { collectCardsAs, getPrintedImprovementVp } from '../helpers/card-type'
import { bonusVpLeaf, gainLeaf, payLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H040_PilgrimageSite'

registerPlayerActionSpace({
  cardId: CARD_ID,
  access: 'all',
  createDefinition: ownerId => definePlayerActionSpaceFlow({
    id: CARD_ID,
    nameKey: 'cards.H040_PilgrimageSite.name',
    descriptionKey: `cardFaces.${CARD_ID}.description`,
    canBeExecutedByPlayer: (_state, player) => player.resources.grain >= 1,
    flowFactory: ({ player }) => ({ type: 'seq', children: [
      player.id === ownerId
        ? payLeaf({ cardId: CARD_ID, cost: { grain: 1 } })
        : { type: 'leaf', actionId: 'gain', sourceCard: CARD_ID, params: { grain: 1, recipientPlayerId: ownerId, payerId: player.id } },
      gainLeaf(CARD_ID, { vegetable: 1, stone: 1 }),
      bonusVpLeaf(CARD_ID, 1),
    ] }),
  }),
})

const cardImpl = {
  prerequisiteCheck: player => [...new Set([...collectCardsAs(player, 'major'), ...collectCardsAs(player, 'minor')])]
    .reduce((total, cardId) => total + getPrintedImprovementVp(cardId), 0) >= 3,
  effect: {
    id: CARD_ID,
    onBuy: state => {
      for (const space of createPlayerActionSpaces(state)) {
        if (!state.actionSpaces.some(entry => entry.id === space.id)) state.actionSpaces.push(space)
      }
    },
  },
} satisfies CardImpl

export const H040_PilgrimageSite = definePlayerActionCard({
  meta: {
    id: "H040_PilgrimageSite",
    name: "Pilgrimage Site",
    deck: "H",
    number: 40,
    playerActionCardType: 'minor',
    category: "GOODS_PROVIDER",
    desc: ["This card is an action space for all. A player who uses it must pay you 1 <GRAIN> and gets 1 <VEGETABLE>, 1 <STONE>, and 1 <SCORE>. If you use it, pay to the general supply."],
    cost: {},
    extraVp: true,
    prerequisite: "At least 3 <SCORE> on Improvements excluding Bonus Points",
    implemented: true,
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})
