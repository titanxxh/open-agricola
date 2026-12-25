import { defineOccupationCard } from '../card-source'
import { getStableCountForCards } from '../../domain/stables'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G136_StableArtificer'

export const G136_StableArtificer = defineOccupationCard({
  meta: {
    id: "G136_StableArtificer",
    name: "Stable Artificer",
    deck: "G",
    number: 136,
    category: "POINTS_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. During scoring, each player with 4 <STABLE> on their Farm gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: state => {
        const wood = [1, 3, 6, 9].filter(t => 14 - state.round >= t).length
        if (wood) return gainLeaf(CARD_ID, { wood })
      },
      computeSharedPostScore: state =>
        state.players
          .filter(player => getStableCountForCards(player) === 4)
          .map(player => ({ playerId: player.id, score: 3 })),
    },
  },
})
