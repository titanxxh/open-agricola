import { defineOccupationCard } from '../card-source'
import type { PlayerState } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'E111_Recluse'

const hasMinorImprovement = (player: PlayerState): boolean =>
  player.minorPlayed.length > 0 ||
  player.improvements.some(cardId => player.improvementTypeOverrides?.[cardId] === 'minor')

const cardImpl = {
  effect: {
  id: CARD_ID,
  stageEligibility: { onRoundStart: (_state, player) => !hasMinorImprovement(player) },
  onRoundStart: (_state, player, ctx) => {
    if (!ctx?.roundPreparation && hasMinorImprovement(player)) return
    return gainLeaf(CARD_ID, { food: 1 })
  },
  onStartHarvest: (_state, player) => {
    if (hasMinorImprovement(player)) return
    return gainLeaf(CARD_ID, { wood: 1 })
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E111_Recluse = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Recluse',
    deck: 'E',
    number: 111,
    category: 'FOOD_PROVIDER',
    desc: [
        'As long as you have no minor improvements in front of you, you get 1 <FOOD> at the start of each round and 1 <WOOD> at the start of each harvest.',
      ],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const E111_Recluse_impl = E111_Recluse.impl
