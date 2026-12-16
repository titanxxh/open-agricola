import { defineOccupationCard } from '../../card-source'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM011_Contractor'

const materials = ['wood', 'clay', 'reed', 'stone'] as const

const substitution = (resource: typeof materials[number], limit: number) => ({
  from: { food: 1 },
  to: { [resource]: 1 },
  max: limit,
  scope: 'action' as const,
  groupId: CARD_ID,
  groupMax: limit,
})

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-improvement',
    cardIds: [CARD_ID],
    actions: ['improvement'],
    phases: ['computeCosts'],
    handler: () => ({
      trades: materials.map(resource => ({
        ...substitution(resource, 1),
        source: CARD_ID,
        sourceId: CARD_ID,
      })),
    }),
  }],
  modifiers: materials.flatMap(resource => [
    { type: 'trade', cardId: CARD_ID, appliesTo: ['construct'], ...substitution(resource, 2) },
    { type: 'trade', cardId: CARD_ID, appliesTo: ['renovation'], ...substitution(resource, 1) },
  ]),
} satisfies CardImpl

export const CWM011_Contractor = defineOccupationCard({
  meta: {
    id: 'CWM011_Contractor',
    name: "Contractor",
    deck: 'CWM',
    number: 11,
    desc: ["When building rooms, renovating, or playing an improvement, you may substitute 1 <FOOD> for 1 building resource. You may substitute up to 2 resources per room-building action, or 1 resource per renovation or improvement."],
    cost: {},
    vp: 0,
    prerequisite: "",
    players: '1+',
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM011.png',
  },
  impl: cardImpl,
})

export const CWM011_Contractor_impl = CWM011_Contractor.impl
