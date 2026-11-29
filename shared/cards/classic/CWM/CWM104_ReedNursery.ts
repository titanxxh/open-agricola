import { defineMinorCard } from '../../card-source'
import { getFarmyardFields } from '../../helpers/card-field'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM104_ReedNursery'
const REED_LEVELS = [1, 4, 6, 8] as const

const fieldReed = (player: Parameters<typeof getFarmyardFields>[0]) =>
  getFarmyardFields(player).reduce((sum, field) =>
    sum + field.stacks.reduce((count, stack) => count + (stack.kind === 'reed' ? stack.remaining : 0), 0), 0)

const cardImpl = {
  effect: {
    id: CARD_ID,
    // Only ordinary field tiles: cards that name Grain, Card Fields included, do not take Reed.
    getRuleContributions: () => ({ farmyardFieldCrops: ['reed'] }),
    // Reed in fields counts first; only the shortfall is taken from the supply that other cards may also score.
    computeCostedBonus: (_state, player) => {
      const inFields = fieldReed(player)
      return [
        { cost: {}, score: 0 },
        ...REED_LEVELS.flatMap((reed, index) => {
          const fromSupply = Math.max(0, reed - inFields)
          return player.resources.reed >= fromSupply ? [{ cost: { reed: fromSupply }, score: index + 1 }] : []
        }),
      ]
    },
  },
} satisfies CardImpl

export const CWM104_ReedNursery = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Reed Nursery',
    deck: 'CWM',
    number: 104,
    desc: [
      'You may __Sow__ and harvest <REED> in your <FIELD> as if it were <GRAIN>. At the end of the game, you may exchange 1/4/6/8 <REED> from your supply or from your <FIELD> for 1/2/3/4 bonus <SCORE>.',
    ],
    cost: { reed: 1 },
    vp: 0,
    prerequisite: '',
    passing: false,
    extraVp: true,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM104.png',
  },
  impl: cardImpl,
})

export const CWM104_ReedNursery_impl = CWM104_ReedNursery.impl
