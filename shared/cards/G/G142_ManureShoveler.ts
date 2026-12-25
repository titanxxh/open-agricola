import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { animalKeysForState } from '../../contract/animals'
import { gainLeaf } from '../helpers/pay-gain-node'
import { evaluateWithGrantedResources } from '../helpers/reserved-resources'
import { sowAction } from '../../actions/effects/sow'

const CARD_ID = 'G142_ManureShoveler'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-sow', cardIds: [CARD_ID], actions: ['sow'], phases: ['before'],
    mandatory: true, requiresTrueAction: true,
    handler: ({ state, player, actionContext, actionHooks }) => {
      const n = animalKeysForState(state).reduce((sum, key) => sum + (player.resources[key] ?? 0), 0)
      if (n < 2) return
      const gain = n >= 6 ? { grain: 1, vegetable: 1 } : n >= 4 ? { vegetable: 1 } : { grain: 1 }
      if (!evaluateWithGrantedResources(state, player, gain, (s, p) =>
        sowAction.canBeExecutedByPlayer(s, p, { actionContext, actionHooks }))) return
      return { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, gain) }
    },
  }],
} satisfies CardImpl

export const G142_ManureShoveler = defineOccupationCard({
  meta: {
    id: "G142_ManureShoveler",
    name: "Manure Shoveler",
    deck: "G",
    number: 142,
    category: "CROP_PROVIDER",
    desc: ["Each time before you take a __Sow__ action, if there are at least 2/4/6 Animals on your Farm, you get 1 <GRAIN>/1 <VEGETABLE>/both 1 <GRAIN> and 1 <VEGETABLE>."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G142_ManureShoveler_impl = G142_ManureShoveler.impl
