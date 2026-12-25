import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'

const CARD_ID = 'F094_Understudy'

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['place-farmer'], phases: ['computeArgs'],
    handler: ({ state, player, actionHooks }) => {
      const extraOptions = state.actionSpaces
        .filter(space => space.id !== 'meeting-place' && space.takenBy.length === 1 && space.takenBy[0]!.playerId === player.id
          && space.canBeExecutedByPlayer(state, player, { actionHooks }))
        .map(space => ({ value: OCCUPIED_SPACE_CHOICE_PREFIX + space.id, labelKey: space.nameKey }))
      if (extraOptions.length) return { extraOptions, sourceCard: CARD_ID }
    },
  }],
} satisfies CardImpl

export const F094_Understudy = defineOccupationCard({
  meta: {
    id: "F094_Understudy",
    name: "Understudy",
    deck: "F",
    number: 94,
    category: "ACTIONS_BOOSTER",
    desc: ["From now on, you can place a second Person on an action space if it is occupied by exactly one of your People. (Newborns count as People.)"],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
