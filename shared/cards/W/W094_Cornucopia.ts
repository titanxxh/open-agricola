import { defineMinorCard } from '../card-source'
import { harvestRounds } from '../../contract/state-constants'
import { spaceHasPlayer } from '../../domain/space'
import { bonusVpLeaf, gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W094_Cornucopia'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state, player) => {
      const occupies = (id: string) => state.actionSpaces.some(space => space.id === id && spaceHasPlayer(space, player.id))
      if (!harvestRounds.includes(state.round) || !occupies('day-laborer') || !occupies('fishing')) return
      return {
        type: 'seq',
        children: [bonusVpLeaf(CARD_ID), { type: 'xor', children: [gainLeaf(CARD_ID, { fruit: 1 }), gainLeaf(CARD_ID, { grain: 1 })] }],
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W094_Cornucopia = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Cornucopia",
    deck: "W",
    number: 94,
    category: "POINTS_PROVIDER",
    desc: ["At the end of the Work Phase of each Round that ends with a Harvest, if you occupy both the __Day Laborer__ and the __Fishing__ action space, you get 1 <SCORE> and your choice of 1 <FRUIT> or 1 <GRAIN>."],
    cost: { food: 1 },
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W094_Cornucopia_impl = W094_Cornucopia.impl
