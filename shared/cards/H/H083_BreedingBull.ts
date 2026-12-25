import { defineMinorCard } from '../card-source'
import { getAssignedAnimalsByType } from '../../domain/animals'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'H083_BreedingBull'

export const H083_BreedingBull = defineMinorCard({
  meta: {
    id: "H083_BreedingBull",
    name: "Breeding Bull",
    deck: "H",
    number: 83,
    category: "LIVESTOCK_PROVIDER",
    desc: ["At the end of the Breeding Phase of each Harvest, each player with exactly 1 <CATTLE> can pay you 1 <FOOD> to get a second <CATTLE>. (You do not need to pay if you use this.)"],
    cost: { food: 2 },
    vp: 2,
    prerequisite: "No Cattle on any Farm",
    implemented: true,
  },
  impl: {
    prerequisiteCheck: (_p, state) =>
      !!state && state.players.every(player => !getAssignedAnimalsByType(player, state).cattle),
    effect: {
      id: CARD_ID,
      onEndHarvest: (state, player) => {
        const children = state.players
          .filter(x => getAssignedAnimalsByType(x, state).cattle === 1 && (x.id === player.id || x.resources.food >= 1))
          .map((x): ActionFlow => ({
            type: 'seq',
            optional: true,
            targetPlayerId: x.id,
            children: [
              ...(x.id === player.id
                ? []
                : [
                    {
                      type: 'leaf' as const,
                      actionId: 'gain',
                      sourceCard: CARD_ID,
                      params: { food: 1, payerId: x.id, recipientPlayerId: player.id },
                    },
                  ]),
              gainLeaf(CARD_ID, { cattle: 1 }),
            ],
          }))
        if (children.length) return { type: 'seq', children }
      },
    },
  },
})
