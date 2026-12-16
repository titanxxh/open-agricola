import { getScoringAnimalCounts } from '../card-rule-contributions'
import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { animalKeysForState } from '../../contract/animals'

const CARD_ID = 'D035_FodderChamber'

const cardImpl = {
  effect: {
  id: CARD_ID,
  computeBonusScore: (state, player) => {
    const counts = getScoringAnimalCounts(player)
    const totalAnimals = animalKeysForState(state).reduce((sum, animal) => sum + counts[animal], 0)
    const divisors = [7, 5, 4, 3, 3, 3]
    const divisor = divisors[state.players.length - 1] ?? 3
    return Math.floor(totalAnimals / divisor)
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D035_FodderChamber = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fodder Chamber",
    deck: "D",
    number: 35,
    category: "POINTS_PROVIDER",
    desc: ['During scoring in a game with 1/2/3/4+ players, you get 1 bonus <SCORE> for every 7th/5th/4th/3rd animal on your farm.'],
    cost: { stone: 3, grain: 3 },
    vp: 2,
    extraVp: true,
  },
  impl: cardImpl,
})

export const D035_FodderChamber_impl = D035_FodderChamber.impl
