import { getScoringAnimalCounts } from '../../card-rule-contributions'
import { defineMinorCard } from '../../card-source'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CFL005_Brabant'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => {
      const counts = getScoringAnimalCounts(player)
      return (['sheep', 'boar', 'cattle'] as const).filter(type => counts[type] === 0).length >= 2 ? 5 : 0
    },
  },
} satisfies CardImpl

export const CFL005_Brabant = defineMinorCard({
  meta: {
    id: 'CFL005_Brabant',
    name: 'Brabant',
    deck: 'CFL',
    number: 5,
    extraVp: true,
    desc: [
      'During scoring, count how many animal types you are missing among <SHEEP>, <BOAR>, and <CATTLE>. If you lack exactly 2 or 3 types, you get 5 bonus <SCORE>. You still lose the usual points for missing animals.',
    ],
    implemented: true,
    artUrl: 'assets/classic/CFL/CFL005.png',
  },
  impl: cardImpl,
})
