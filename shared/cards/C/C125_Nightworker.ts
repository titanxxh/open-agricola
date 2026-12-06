import { defineOccupationCard } from '../card-source'
import type { ActionFlow, Resource } from '../../contract/types'
import type { CardImpl } from '../registry'
import { peopleLeftToPlace } from '../../actions/guest-turns'
import { missingBuildingResourceSpaceIds } from '../../actions/helpers/missing-building-resource-spaces'

const CARD_ID = 'C125_Nightworker'

const BUILDING_RESOURCES: (keyof Resource)[] = ['wood', 'clay', 'reed', 'stone']

const cardImpl = {
  effect: {
  id: CARD_ID,
  onBeforeWork: (state, player, ctx): ActionFlow | undefined => {
    if (peopleLeftToPlace(state, player, ctx?.actionHooks) <= 0) return
    const missingTypes = BUILDING_RESOURCES.filter(
      (r) => (player.resources[r] ?? 0) === 0,
    )
    if (missingTypes.length === 0) return

    const constraints = missingBuildingResourceSpaceIds(state, player)
    if (constraints.length === 0) return

    return {
      type: 'leaf',
      actionId: 'place-farmer',
      optional: true,
      sourceCard: CARD_ID,
      actionContext: { constraints, constraintsMode: 'missing-building-resource' },
    }
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C125_Nightworker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Nightworker',
    deck: 'C',
    number: 125,
    category: 'BUILDING_RESOURCE_PROVIDER',
    desc: ['Before the start of each work phase, you can place a person on an accumulation space of a building resource not in your supply. (Then proceed with the start player.)'],
    cost: {},
    players: '1+',
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const C125_Nightworker_impl = C125_Nightworker.impl
