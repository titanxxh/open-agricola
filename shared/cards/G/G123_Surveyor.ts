import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getReturningPersonPlacements } from '../helpers/round-placement'

const CARD_ID = 'G123_Surveyor'

const RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const

const cardImpl = {
  effect: {
    id: CARD_ID,
    onReturnHome: (state, player) => {
      const placements = getReturningPersonPlacements(state).filter(entry => entry.playerId === player.id)
      const placed = new Set(placements.map(entry => entry.workerId))
      if (!placements.length || !placements.every(entry => state.roundActionOrder.includes(entry.spaceId))
        || !player.workers.every(worker => !worker.isActive || placed.has(worker.id))) return
      return { type: 'xor', children: RESOURCES.map(omitted =>
        gainLeaf(CARD_ID, Object.fromEntries(RESOURCES.filter(key => key !== omitted).map(key => [key, 1])))) }
    },
  },
} satisfies CardImpl

export const G123_Surveyor = defineOccupationCard({
  meta: {
    id: "G123_Surveyor",
    name: "Surveyor",
    deck: "G",
    number: 123,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["In each Returning Home Phase, if all of your People return from action spaces on action space cards, you get 3 different Building Resources of your choice."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
