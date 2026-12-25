import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H101_ChurchWarden'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: state => {
      const wood = [1, 3, 6, 9].filter(n => 14 - state.round >= n).length
      if (wood) return gainLeaf(CARD_ID, { wood })
    },
    computeSharedPostScore: state => state.players.flatMap(p => {
      const count = state.events.filter(e => e.type === 'actionSpace.useStarted' && e.round === 14
        && e.actorPlayerId === p.id && e.newPlacement && e.personUse).length
      return count >= 5 ? [{ playerId: p.id, score: 3 }] : []
    }),
  },
} satisfies CardImpl

export const H101_ChurchWarden = defineOccupationCard({
  meta: {
    id: "H101_ChurchWarden",
    name: "Church Warden",
    deck: "H",
    number: 101,
    category: "POINTS_PROVIDER",
    desc: ["If there are still 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. During scoring, each player who placed 5 People in Round 14 gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H101_ChurchWarden_impl = H101_ChurchWarden.impl
