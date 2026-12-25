import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import { isLessonsSpaceId } from '../helpers/lessons-spaces'
import { countOccupations } from '../helpers/prerequisites'

const CARD_ID = 'G028_Dictionary'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_s, p) => Number(countOccupations(p) >= 7),
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['place-farmer'], phases: ['computeArgs'],
    handler: ({ state }) => ({
      sourceCard: CARD_ID,
      extraOptions: state.actionSpaces.filter(space => isLessonsSpaceId(space.id) && space.takenBy.length > 0)
        .map(space => ({ value: OCCUPIED_SPACE_CHOICE_PREFIX + space.id, labelKey: space.nameKey, sourceCard: CARD_ID })),
    }),
  }],
} satisfies CardImpl

export const G028_Dictionary = defineMinorCard({
  meta: {
    id: "G028_Dictionary",
    name: "Dictionary",
    deck: "G",
    number: 28,
    category: "ACTIONS_BOOSTER",
    desc: ["You can use the __Lessons__ action space even if it is occupied. During scoring, if you have 7 Occupations in play, you get 1 <SCORE>."],
    altCosts: [{ wood: 1 }, { reed: 1 }],
    extraVp: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const G028_Dictionary_impl = G028_Dictionary.impl
