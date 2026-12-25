import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { bonusVpLeaf, payGainFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'F029_Birthstone'

const buyPoint = () => payGainFlow({ cardId: CARD_ID, cost: { stone: 1 }, followUp: [bonusVpLeaf(CARD_ID)] })

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (s, p, _, ctx) => {
      const gained = new Set(p.workers.filter(w => w.isActive && w.isNewborn).map(w => w.id))
      for (const e of [...s.events, ...ctx?.transactionEvents ?? []]) {
        if (e.round !== s.round) continue
        if (e.type === 'worker.promoted' && e.playerId === p.id) gained.add(e.workerId)
        if (e.type === 'worker.placed' && e.actorPlayerId === p.id
          && (e.sourceActionId === 'family-growth' || e.spaceId === 'home')) gained.add(e.workerId)
      }
      const count = Math.min(gained.size, p.resources.stone)
      if (count) return count === 1 ? buyPoint() : { type: 'seq', children: Array.from({ length: count }, buyPoint) }
    },
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['family-growth'], phases: ['after'],
    handler: ({ player }) => player.resources.stone ? { sourceCard: CARD_ID, flow: buyPoint() } : undefined,
  }],
} satisfies CardImpl

export const F029_Birthstone = defineMinorCard({
  meta: {
    id: "F029_Birthstone",
    name: "Birthstone",
    deck: "F",
    number: 29,
    category: "POINTS_PROVIDER",
    desc: ["Each time you grow your Family, you can pay 1 <STONE> for 1 <SCORE>, even retroactively for all People that you gained this Round."],
    cost: {},
    extraVp: true,
    implemented: true,
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const F029_Birthstone_impl = F029_Birthstone.impl
