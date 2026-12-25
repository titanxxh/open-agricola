import { defineOccupationCard } from '../card-source'
import { getAssignedAnimalCount } from '../../domain/animals'
import { getStoredResource } from '../helpers/card-storage'
import type { Resource } from '../../contract/types'

const CARD_ID = 'F163_Workaholic'

export const F163_Workaholic = defineOccupationCard({
  meta: {
    id: "F163_Workaholic",
    name: "Workaholic",
    deck: "F",
    number: 163,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["When you play this card, if there are no Animals on your Farm, place 5 <WOOD>, 4 <CLAY>, and 3 <STONE> here. As soon as you have 5/7/9 Animals, you get all that <WOOD>/<CLAY>/<STONE>."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  presentation: { counters: ['wood', 'clay', 'stone'] },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: (state, player) =>
        getAssignedAnimalCount(player, state) === 0
          ? { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { wood: 5, clay: 4, stone: 3 } }
          : undefined,
    },
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        events: ['farm.animalMoved', 'resource.moved'],
        scope: 'any',
        phases: ['after'],
        mandatory: true,
        handler: ({ state, ownerPlayer, player }) => {
          const owner = ownerPlayer ?? player
          const animals = getAssignedAnimalCount(owner, state)
          const params: Partial<Resource> = {}
          for (const [resource, threshold] of [
            ['wood', 5],
            ['clay', 7],
            ['stone', 9],
          ] as const) {
            if (animals < threshold) continue
            const stored = getStoredResource(owner, CARD_ID, resource)
            if (stored) params[resource] = stored
          }
          if (Object.keys(params).length)
            return {
              flow: { type: 'leaf', sourceCard: CARD_ID, actionId: 'take-from-card', params, targetPlayerId: owner.id },
            }
        },
      },
    ],
  },
})
