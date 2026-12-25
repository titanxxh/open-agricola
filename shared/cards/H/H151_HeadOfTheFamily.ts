import { defineOccupationCard } from '../card-source'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'H151_HeadOfTheFamily'

const hasRoomAction = (flow?: ActionFlow): boolean =>
  !flow ? false : flow.type === 'leaf' ? flow.actionId === 'construct' : flow.children.some(hasRoomAction)

export const H151_HeadOfTheFamily = defineOccupationCard({
  meta: {
    id: "H151_HeadOfTheFamily",
    name: "Head of the Family",
    deck: "H",
    number: 151,
    category: "ACTIONS_BOOSTER",
    desc: ["You can use any of the __Wish for Children__ action spaces and any action spaces that allow you to build Rooms even if they are occupied by another player's Person."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: {
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        actions: ['place-farmer'],
        phases: ['computeArgs'],
        handler: ({ state, player, actionHooks }) => ({
          sourceCard: CARD_ID,
          extraOptions: state.actionSpaces
            .filter(space => space.takenBy.some(person => !person.synthetic && person.playerId !== player.id))
            .filter(
              space =>
                ['wish-children', 'urgent-wish-children', 'modest-wish-children-56'].includes(space.id) ||
                hasRoomAction(space.flow ?? space.flowFactory?.({ state, player, space, actionHooks })),
            )
            .map(space => ({
              value: OCCUPIED_SPACE_CHOICE_PREFIX + space.id,
              labelKey: space.nameKey,
              sourceCard: CARD_ID,
            })),
        }),
      },
    ],
  },
})
