import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { registerHandDiscard } from '../helpers/hand-discard'
import { gainLeaf } from '../helpers/pay-gain-node'
import { isUsedThisTurnOrGap, markUsedThisTurnOrGapLeaf } from '../helpers/turn-token'

const CARD_ID = 'G125_VillageHead'
const { canDiscard, discardLeaf } = registerHandDiscard(CARD_ID)

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
    handler: ({ state, player }) => {
      if (state.roundPhase !== 'work' || state.players[state.currentPlayerIndex]?.id !== player.id
        || !canDiscard(player) || isUsedThisTurnOrGap(player, CARD_ID)) return
      return { sourceCard: CARD_ID, flow: { type: 'seq', children: [
        discardLeaf(),
        markUsedThisTurnOrGapLeaf(player, CARD_ID),
        { type: 'xor', children: (['wood', 'clay', 'reed', 'stone'] as const).map(resource => gainLeaf(CARD_ID, { [resource]: 1 })) },
      ] } }
    },
  }],
} satisfies CardImpl

export const G125_VillageHead = defineOccupationCard({
  meta: {
    id: "G125_VillageHead",
    name: "Village Head",
    deck: "G",
    number: 125,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Once per your Turn, you can remove 1 card in your hand from play to get 1 Building Resource of your choice."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
