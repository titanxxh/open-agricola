import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isLessonsSpaceId } from '../helpers/lessons-spaces'
import { countOccupations } from '../helpers/prerequisites'
import type { CardImpl } from '../registry'

const CARD_ID = 'F097_FarmSchoolGraduate'
const listener: CardListenerRegistration = {
  id: 'F097-farm-school-graduate-no-lessons',
  cardIds: [CARD_ID],
  phases: ['isDoable'],
  globalQuery: true,
  handler: context => isLessonsSpaceId(context.actionId) ? { doable: false } : undefined,
}

const cardImpl = {
  listeners: [listener],
  prerequisiteCheck: player => countOccupations(player) === 0,
  effect: {
    id: CARD_ID,
    onStartHarvest: () => ({
      type: 'leaf',
      actionId: 'occupation',
      optional: true,
      sourceCard: CARD_ID,
      params: { exactCost: { food: 2 } },
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F097_FarmSchoolGraduate = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Farm School Graduate",
    deck: "F",
    number: 97,
    category: "ACTIONS_BOOSTER",
    desc: ["You can only play this card as your first Occupation. You may no longer use any __Lessons__ action spaces. At the start of each Harvest, you can pay 2 <FOOD> to play an Occupation."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F097_FarmSchoolGraduate_impl = F097_FarmSchoolGraduate.impl
