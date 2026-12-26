import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionSpace } from '../../contract/types'
import { hasLegalPlaceFarmerTargets } from '../../actions/effects/place-farmer'
import { peopleLeftToPlace } from '../../actions/guest-turns'
import { isAccumulationSpace } from '../helpers/action-space-categories'

const CARD_ID = 'H146_TopPerformer'

const buildingResourcesOn = ({ resources: { wood, clay, reed, stone } }: ActionSpace) => wood + clay + reed + stone

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBeforeWork: (state, player, ctx) => {
      if (peopleLeftToPlace(state, player, ctx?.actionHooks) <= 0) return
      const spaces = state.actionSpaces.filter(isAccumulationSpace)
      const most = Math.max(...spaces.map(buildingResourcesOn))
      if (most <= 0) return
      const actionContext = {
        constraints: spaces.filter(space => buildingResourcesOn(space) === most).map(space => space.id),
      }
      if (!hasLegalPlaceFarmerTargets(state, player, ctx?.actionHooks, CARD_ID, actionContext)) return
      return { type: 'leaf', actionId: 'place-farmer', sourceCard: CARD_ID, actionContext }
    },
  },
} satisfies CardImpl

export const H146_TopPerformer = defineOccupationCard({
  meta: {
    id: "H146_TopPerformer",
    name: "Top Performer",
    deck: "H",
    number: 146,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately before the start of each Work Phase, you must place a Person on an accumulation space with the most Building Resources at that time."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})
