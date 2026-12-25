import { activeWorkers, availableWorkers } from '../../domain/player'
import { defineMinorCard } from '../card-source'
import { getWorkersHeldOnCard } from '../helpers/card-held-workers'
import type { CardImpl } from '../registry'

const CARD_ID = 'G035_Honeymoon'

const cardImpl = {
  prerequisiteCheck: (player, state) => (!state || state.round <= 13) && activeWorkers(player).length >= 2,
  effect: {
    id: CARD_ID,
    onEndPreparation: (state, player) => {
      if (state.round !== 14) return
      const sick = state.enableFarmersOfTheMoor ? new Set(player.sickWorkerIds ?? []) : undefined
      const healthyFamily = availableWorkers(state, player).filter(
        worker => worker.isActive && !worker.supplyUse && !sick?.has(worker.id),
      )
      const candidates =
        healthyFamily.length >= 2
          ? healthyFamily
          : availableWorkers(state, player).filter(worker => worker.isActive && !worker.supplyUse)
      const heldIds = candidates.slice(0, 2).map(worker => worker.id)
      if (heldIds.length === 0) return
      return {
        type: 'leaf',
        actionId: 'special-effect',
        sourceCard: CARD_ID,
        params: { kind: 'set-extra-data', key: 'heldWorkerIds', value: heldIds },
      }
    },
    getStatePresentation: player => {
      const held = getWorkersHeldOnCard(player, CARD_ID)
      return held.length > 0 ? { heldWorkerId: held[0] } : {}
    },
  },
} satisfies CardImpl

export const G035_Honeymoon = defineMinorCard({
  meta: {
    id: "G035_Honeymoon",
    name: "Honeymoon",
    deck: "G",
    number: 35,
    category: "POINTS_PROVIDER",
    desc: ["In Round 14, you cannot place 2 of your People."],
    cost: { food: 2 },
    vp: 5,
    prerequisite: "Play in Round 13 or before",
    implemented: true,
  },
  impl: cardImpl,
})
