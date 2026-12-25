import { defineOccupationCard } from '../card-source'
import { peopleLeftToPlace } from '../../actions/guest-turns'
import { getRoundSpaceActionId } from '../helpers/round-action-topology'

const CARD_ID = 'G152_EagerStudent'

export const G152_EagerStudent = defineOccupationCard({
  meta: {
    id: "G152_EagerStudent",
    name: "Eager Student",
    deck: "G",
    number: 152,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately after each time you use the most recent action space card with your last Person in a Round, you can play 1 Occupation for an Occupation cost of 1 <FOOD>."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: {
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        actionSpaces: 'all',
        phases: ['immediatelyAfter'],
        handler: ({ player, state, space, actionHooks, actionSpaceUse }) => {
          if (
            !actionSpaceUse?.personUse ||
            space.id !== getRoundSpaceActionId(state, state.round) ||
            peopleLeftToPlace(state, player, actionHooks)
          )
            return
          return {
            flow: {
              type: 'leaf',
              actionId: 'occupation',
              sourceCard: CARD_ID,
              optional: true,
              params: { exactCost: { food: 1 } },
            },
          }
        },
      },
    ],
  },
})
