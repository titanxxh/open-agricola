import { animalKeysForState } from '../../../contract/animals'
import { getScoringAnimalCounts } from '../../card-rule-contributions'
import { defineMinorCard } from '../../card-source'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CFL005_Brabant'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (state, player) => {
      const counts = getScoringAnimalCounts(player)
      const missing = animalKeysForState(state).filter(type => counts[type] === 0).length
      return missing === 2 || missing === 3 ? 5 : 0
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
      'During scoring, you get 5 bonus <SCORE> if you have no animals of exactly 2 or 3 types. Count <SHEEP>, <BOAR>, and <CATTLE>, plus <HORSE> in Farmers of the Moor. Apply the usual penalties for missing animal types.',
    ],
    implemented: true,
    artUrl: 'assets/classic/CFL/CFL005.png',
  },
  impl: cardImpl,
})
