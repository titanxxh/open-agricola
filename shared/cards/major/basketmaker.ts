import { defineMajorCard } from '../card-source'
import { createSingleHarvestExchange } from '../helpers/stage-effects'
import type { CostedBonusHandler } from '../card-effects'
import { workshopBonusLevels } from '../helpers/workshop-scoring'

const computeCostedBonus: CostedBonusHandler = (_state, player, context) =>
  workshopBonusLevels(player, context, 'reed', [2, 4, 5])

const buildBasketImpl = (cardId: string) => ({
  effect: {
    id: cardId,
    onHarvest: createSingleHarvestExchange(cardId),
    computeCostedBonus,
  },
})

export const Major_Basket = defineMajorCard({
  meta: {
  id: 'Major_Basket',
  name: 'Basketmaker',
  deck: 'major',
  number: 10,
  cost: { reed: 2, stone: 2 },
  vp: 2,
  extraVp: true,
  basketmakerIdentity: true,
  exchanges: [{ from: { reed: 1 }, to: { food: 3 }, max: 1, triggers: ['harvest'] }],
  waresSalesmanGains: [{ reed: 2 }],
  desc: [
    '[Harvest]',
    '<REED> <ARROW-1X> 3<FOOD>',
    '[Scoring]',
    '2/4/5<REED> <ARROW-1X> 1/2/3<SCORE>',
  ],
},
  impl: buildBasketImpl('Major_Basket'),
})

export const Major_Basket2 = defineMajorCard({
  meta: {
  id: 'Major_Basket2',
  name: 'Basketmaker',
  deck: 'major',
  number: 18,
  cost: { reed: 2, stone: 3 },
  vp: 2,
  extraVp: true,
  basketmakerIdentity: true,
  exchanges: [{ from: { reed: 1 }, to: { food: 3 }, max: 1, triggers: ['harvest'] }],
  waresSalesmanGains: [{ reed: 2 }],
  desc: [
    '[Harvest]',
    '<REED> <ARROW-1X> 3<FOOD>',
    '[Scoring]',
    '2/4/5<REED> <ARROW-1X> 1/2/3<SCORE>',
  ],
},
  impl: buildBasketImpl('Major_Basket2'),
})
