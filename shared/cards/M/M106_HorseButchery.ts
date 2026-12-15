import { defineMinorCard } from '../card-source'
import { takeMajorImprovementFromSupply } from '../major/supply'

const CARD_ID = 'M106_HorseButchery'
const SLAUGHTERHOUSES = ['Major_Moor_HorseSlaughterhouse1', 'Major_Moor_HorseSlaughterhouse2']

export const M106_HorseButchery = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Horse Butchery",
    deck: "M",
    number: 106,
    alsoCountsAs: ['major'],
    category: "FOOD_PROVIDER",
    desc: [
      'To play this card, remove one of your Horse Slaughterhouses from the game. They start under the Fireplaces.',
      '[Anytime]',
      '<SHEEP><ARROW>1<FOOD>    <PIG><ARROW>2<FOOD>    <CATTLE><ARROW>3<FOOD>',
      '<HORSE><ARROW>2<FOOD>    2<HORSE><ARROW>5<FOOD>',
    ],
    cost: {},
    vp: 3,
    isCookery: true,
    exchanges: [
        { from: { sheep: 1 }, to: { food: 1 }, sourceId: CARD_ID, triggers: ['anytime'] },
        { from: { boar: 1 }, to: { food: 2 }, sourceId: CARD_ID, triggers: ['anytime'] },
        { from: { cattle: 1 }, to: { food: 3 }, sourceId: CARD_ID, triggers: ['anytime'] },
        { from: { horse: 1 }, to: { food: 2 }, sourceId: CARD_ID, triggers: ['anytime'] },
        { from: { horse: 2 }, to: { food: 5 }, sourceId: CARD_ID, triggers: ['anytime'] },
    ],
    returnCards: SLAUGHTERHOUSES,
    removesPaidCard: true,
    implemented: true,
    requiresFarmersOfTheMoor: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: (state, _player, payment) => {
        const returned = payment?.returnedCardId
        if (returned && SLAUGHTERHOUSES.includes(returned)) takeMajorImprovementFromSupply(state, returned)
      },
    },
  },
})
