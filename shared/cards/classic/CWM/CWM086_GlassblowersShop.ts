import { defineMinorCard } from '../../card-source'
import { createSingleHarvestExchange } from '../../helpers/stage-effects'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM086_GlassblowersShop'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onHarvest: createSingleHarvestExchange(CARD_ID),
    computeCostedBonus: (_state, player) => [
      { cost: {}, score: 0 },
      ...[2, 4, 5].flatMap((clay, index) =>
        player.resources.clay >= clay ? [{ cost: { clay }, score: index + 1 }] : [],
      ),
    ],
  },
} satisfies CardImpl

export const CWM086_GlassblowersShop = defineMinorCard({
  meta: {
    returnCards: ['Major_Pottery'],
    alsoCountsAs: ['major'],
    potteryIdentity: true,
    replacesPotteryBonus: true,
    exchanges: [{ from: { clay: 1 }, to: { food: 3 }, triggers: ['harvest'], max: 1 }],

    id: 'CWM086_GlassblowersShop',
    name: "Glassblower's Shop",
    deck: 'CWM',
    number: 86,
    desc: [
      'Once per harvest, you may convert 1 <CLAY> into 3 <FOOD>. At game end, 2/4/5+ <CLAY> score 1/2/3 bonus <SCORE>. A repurchased Pottery can convert 1 more <CLAY> each harvest but earns no bonus <SCORE>. This single improvement counts as both major and minor.',
    ],
    cost: {},
    vp: 3,
    passing: false,
    extraVp: true,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM086.png',
  },
  impl: cardImpl,
})

export const CWM086_GlassblowersShop_impl = CWM086_GlassblowersShop.impl
