import { defineMajorCard } from '../card-source'
import { createSingleHarvestExchange } from '../helpers/stage-effects'
import type { CostedBonusHandler } from '../card-effects'
import { workshopBonusLevels } from '../helpers/workshop-scoring'

const computeCostedBonus: CostedBonusHandler = (_state, player, context) =>
  workshopBonusLevels(player, context, 'wood', [3, 5, 7])

const buildJoineryImpl = (cardId: string) => ({
  effect: {
    id: cardId,
    onHarvest: createSingleHarvestExchange(cardId),
    computeCostedBonus,
  },
})

export const Major_Joinery = defineMajorCard({
  meta: {
  id: 'Major_Joinery',
  name: 'Joinery',
  deck: 'major',
  number: 8,
  cost: { wood: 2, stone: 2 },
  vp: 2,
  extraVp: true,
  joineryIdentity: true,
  exchanges: [{ from: { wood: 1 }, to: { food: 2 }, max: 1, triggers: ['harvest'] }],
  waresSalesmanGains: [{ wood: 1, reed: 1 }],
  desc: [
    '[Harvest]',
    '<WOOD> <ARROW-1X> 2<FOOD>',
    '[Scoring]',
    '3/5/7<WOOD> <ARROW-1X> 1/2/3<SCORE>',
  ],
},
  impl: buildJoineryImpl('Major_Joinery'),
})

export const Major_Joinery2 = defineMajorCard({
  meta: {
  id: 'Major_Joinery2',
  name: 'Joinery',
  deck: 'major',
  number: 16,
  cost: { wood: 2, stone: 3 },
  vp: 2,
  extraVp: true,
  joineryIdentity: true,
  exchanges: [{ from: { wood: 1 }, to: { food: 2 }, max: 1, triggers: ['harvest'] }],
  waresSalesmanGains: [{ wood: 1, reed: 1 }],
  desc: [
    '[Harvest]',
    '<WOOD> <ARROW-1X> 2<FOOD>',
    '[Scoring]',
    '3/5/7<WOOD> <ARROW-1X> 1/2/3<SCORE>',
  ],
},
  impl: buildJoineryImpl('Major_Joinery2'),
})
