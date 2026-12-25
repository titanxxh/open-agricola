import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { workersAvailable } from '../../domain/player'
import { canPlaceWorkerOnSpace, openRoundForSpace } from '../../actions/helpers/placement-availability'

const CARD_ID = 'F021_BackDoor'

const cardImpl = {
  prerequisiteCheck: (_player, state) =>
    !!state &&
    state.actionSpaces.some((space) => space.id === 'wish-children' && openRoundForSpace(state, space) <= state.round),
  effect: {
    id: CARD_ID,
    onBuy: (state, player, _payment, ctx) => {
      const space = state.actionSpaces.find(s => s.id === 'wish-children')
      if (!space?.takenBy.some(w => w.playerId !== player.id) || !workersAvailable(state, player)
        || !canPlaceWorkerOnSpace(state, player, space, { actionHooks: ctx?.actionHooks, allowOccupied: true })) return
      return {
        optional: true,
        type: 'leaf',
        actionId: 'place-farmer-on-space',
        sourceCard: CARD_ID,
        params: { spaceId: 'wish-children', allowOccupied: true },
      }
    },
  },
} satisfies CardImpl

export const F021_BackDoor = defineMinorCard({
  meta: {
    id: "F021_BackDoor",
    name: "Back Door",
    deck: "F",
    number: 21,
    category: "ACTIONS_BOOSTER",
    desc: ["When you play this card, if the __Wish for Children__ action space is occupied by another player, you can immediately place a Person on that space and use it."],
    cost: {},
    prerequisite: "Basic Wish for Children action space revealed",
    implemented: true,
  },
  impl: cardImpl,
})

export const F021_BackDoor_impl = F021_BackDoor.impl
