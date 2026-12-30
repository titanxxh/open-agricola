import { defineMajorCard } from '../card-source'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { PaymentSolver } from '../../actions/payment'
import { validatePlowSelection } from '../../domain/farmyard'
import { getUnusedFarmyardTilePositions } from '../../domain/farmyard-usage-core'
import { winterPlowFoodCost } from '../../seasons/rules'
import { collectLockedFarmTileKeys } from '../card-effects'
import { coveredSpaceRules, millGoods, millImpl } from '../helpers/mill'
import { payLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'Major_Irrigation_FurrowMill'
const PLOW_TWO = 'card_Major_Irrigation_FurrowMill_plow-two'

const canPlowTwoFields = (player: PlayerState): boolean => {
  const plowOnce = (farmer: PlayerState) => {
    const locked = collectLockedFarmTileKeys(farmer)
    return getUnusedFarmyardTilePositions(farmer).flatMap(tile => {
      const plowed = validatePlowSelection(farmer, tile, locked)
      return plowed.ok ? [plowed.player] : []
    })
  }
  return plowOnce(player).some(plowed => plowOnce(plowed).length > 0)
}

const plowTwoFlow: ActionFlow = {
  type: 'seq',
  children: [
    payLeaf({ cardId: CARD_ID, cost: { food: 2 } }),
    { type: 'leaf', actionId: 'plow' },
    { type: 'leaf', actionId: 'plow' },
  ],
}

registerAdHocAction({
  id: PLOW_TWO,
  nameKey: 'actions.farmland.plowTwo',
  descriptionKey: 'actions.farmland.plowTwo',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player) => canPlowTwoFields(player)
    && PaymentSolver.canAffordTypedFlatCost(player, { food: 2 + 2 * winterPlowFoodCost(state) }, undefined, state),
  flowFactory: () => plowTwoFlow,
  execute: () => ({ type: 'flow', flow: plowTwoFlow }),
})

export const Major_Irrigation_FurrowMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Furrow Mill',
    deck: 'major',
    number: 210,
    category: 'GOODS_PROVIDER',
    cost: { wood: 1, food: 2 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Farmland__ (all players): plow 1 <FIELD>, or pay 2 <FOOD> to plow exactly 2 <FIELD>.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 <VEGETABLE> for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('vegetable'),
  impl: millImpl(CARD_ID, {
    good: 'vegetable',
    spaceId: 'farmland',
    descriptionKey: 'actions.farmland.coveredDescription',
    rules: {
      ...coveredSpaceRules('farmland', {
        type: 'xor',
        children: [{ type: 'leaf', actionId: 'plow' }, { type: 'leaf', actionId: PLOW_TWO }],
      }),
      strictCanExecute: true,
    },
  }),
})
