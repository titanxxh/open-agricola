import { defineMinorCard } from '../card-source'
import { playerHasCardCapability } from '../helpers/card-type'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'E058_LunchtimeBeer'

const cardImpl = {
  effect: {
    id: CARD_ID,
    maySkipHarvestFieldPhase: true,
    onStartHarvest: (state, player) => {
      if (playerHasCardCapability(player, 'forbidsHarvestFieldPhaseSkip')) return
      return {
        type: 'seq',
        optional: true,
        children: [
          gainLeaf(CARD_ID, { food: 1 }),
          {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: {
              kind: 'set-extra-data',
              key: 'passFieldAndBreedRound',
              value: state.round,
            },
          },
        ],
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E058_LunchtimeBeer = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Lunchtime Beer',
    deck: 'E',
    number: 58,
    category: 'FOOD_PROVIDER',
    desc: ['At the start of each harvest, you can choose to skip the <FIELD> and breeding phase of that harvest and get exactly 1 <FOOD> instead.'],
    cost: {},
  },
  impl: cardImpl,
})

export const E058_LunchtimeBeer_impl = E058_LunchtimeBeer.impl
