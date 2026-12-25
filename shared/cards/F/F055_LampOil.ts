import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { animalKeysForState } from '../../contract/animals'
import { hasPlayableOccupationChoice } from '../../actions/effects/occupation'
import { evaluateWithGrantedResources } from '../helpers/reserved-resources'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F055_LampOil'

const cardImpl = {
  prerequisiteCheck: (p, state) => animalKeysForState(state).reduce((n, animal) => n + (p.resources[animal] ?? 0), 0) >= 2,
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['occupation'], phases: ['before'], mandatory: true,
    handler: ({ state, player, actionHooks, space, params }) => {
      if (!evaluateWithGrantedResources(state, player, { food: 1 }, (s, p) =>
        hasPlayableOccupationChoice(s, p, space.id, params, actionHooks))) return
      return { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, { food: 1 }) }
    },
  }],
} satisfies CardImpl

export const F055_LampOil = defineMinorCard({
  meta: {
    id: "F055_LampOil",
    name: "Lamp Oil",
    deck: "F",
    number: 55,
    category: "FOOD_PROVIDER",
    desc: ["Each time before you pay the Occupation cost when playing an Occupation, you get 1 <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "2 Animals",
    implemented: true,
  },
  impl: cardImpl,
})

export const F055_LampOil_impl = F055_LampOil.impl
