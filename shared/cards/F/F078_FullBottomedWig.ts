import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F078_FullBottomedWig'

const cardImpl = {
  modifiers: [
    {
      type: 'remove-resource',
      cardId: CARD_ID,
      appliesTo: ['renovation'],
      resources: ['reed'],
    },
  ],
} satisfies CardImpl

export const F078_FullBottomedWig = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Full-Bottomed Wig",
    deck: "F",
    number: 78,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You no longer need <REED> to renovate your House."],
    cost: {},
    vp: 1,
    prerequisite: "3 Sheep",
  },
  impl: cardImpl,
})

export const F078_FullBottomedWig_impl = F078_FullBottomedWig.impl
