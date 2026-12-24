import { defineMinorCard } from '../card-source'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H035_LionsMound'

const EARLIEST_ROUND_BY_PLAYERS = [13, 11, 9, 7, 5, 4]

const cardImpl = {
  prerequisiteCheck: (_player, state) =>
    !!state && state.round >= (EARLIEST_ROUND_BY_PLAYERS[state.players.length - 1] ?? 4),
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state, player) => {
      for (const id of state.roundActionOrder.slice(0, state.round)) {
        const workers = state.actionSpaces.find(space => space.id === id)?.takenBy ?? []
        if (workers.some(worker => worker.playerId === player.id)) return bonusVpLeaf(CARD_ID)
        if (workers.length > 0) return
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H035_LionsMound = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Lion's Mound",
    deck: "H",
    number: 35,
    category: "POINTS_PROVIDER",
    desc: ["At the end of each Work Phase, if no other player occupies an action space card with a lower Round number than you do, you get 1 <SCORE>. (*with 1/2/3/4/5/6 players)"],
    cost: { clay: 5 },
    vp: 1,
    extraVp: true,
    prerequisite: "Play in Round 13/11/9/7/5/4 or later*",
  },
  impl: cardImpl,
})

export const H035_LionsMound_impl = H035_LionsMound.impl
