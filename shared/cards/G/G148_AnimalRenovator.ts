import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'G148_AnimalRenovator'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => player.houseType === 'wood'
      ? { type: 'leaf', actionId: 'renovate-house', sourceCard: CARD_ID, optional: true, actionContext: { trueAction: false } }
      : undefined,
    onComputeAnimalZones: (player, zones) => {
      if (player.houseType === 'wood') return
      zones.push({
        id: 'card:' + CARD_ID, cardId: CARD_ID, zoneType: 'card',
        capacity: player.houseType === 'stone' ? 4 : 2, allowedAnimalType: null,
      })
    },
  },
} satisfies CardImpl

export const G148_AnimalRenovator = defineOccupationCard({
  meta: {
    id: "G148_AnimalRenovator",
    name: "Animal Renovator",
    deck: "G",
    number: 148,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately renovate your Wooden House. Once you live in a <CLAY> or Stone House, this card can hold 2 or 4 Animals of any types, respectively."],
    cost: {},
    players: "4+",
    animalHolder: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const G148_AnimalRenovator_impl = G148_AnimalRenovator.impl
