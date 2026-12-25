import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { selectedRenovationTarget, sourcedMandatoryBonus } from '../helpers/renovation-cost'
import type { CardImpl } from '../registry'

const CARD_ID = 'H123_TrainedRenovator'
const listener: CardListenerRegistration = {
  id: 'H123-trained-renovator-renovation-cost',
  cardIds: [CARD_ID],
  phases: ['computeCosts'],
  actions: ['renovate-house'],
  handler: context => {
    const target = selectedRenovationTarget(context)
    if (!target) return
    return { bonuses: [sourcedMandatoryBonus(CARD_ID, { [target]: 2 })] }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H123_TrainedRenovator = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Trained Renovator",
    deck: "H",
    number: 123,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Renovating to <CLAY> costs you 2 <CLAY> less. Renovating to <STONE> costs you 2 <STONE> less."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const H123_TrainedRenovator_impl = H123_TrainedRenovator.impl
