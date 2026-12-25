import { defineMinorCard } from '../card-source'
import { getFarmyardFields } from '../helpers/card-field'
import { buildFarmyardCardAnimalZone, computeAnimalZones } from '../../domain/animal-zones'

const CARD_ID = 'F031_Corral'

export const F031_Corral = defineMinorCard({
  meta: {
    id: "F031_Corral",
    name: "Corral",
    deck: "F",
    number: 31,
    category: "POINTS_PROVIDER",
    desc: ["You can keep up to 2 Animals of the same type in each empty <FIELD> orthogonally adjacent to your House. During scoring, you get 1 <SCORE> for each such <FIELD> holding Animals."],
    cost: { wood: 3 },
    extraVp: true,
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onComputeAnimalZones: (player, zones) => {
        for (const { row, col, stacks } of getFarmyardFields(player)) {
          if (stacks.length || !player.roomTiles.some(t => Math.abs(t.row - row) + Math.abs(t.col - col) === 1)) continue
          zones.push({
            ...buildFarmyardCardAnimalZone(CARD_ID, { capacity: 2, farmPosition: { row, col } }),
            maxAnimalTypes: 1,
          })
        }
      },
      computeBonusScore: (state, player) =>
        computeAnimalZones(player, state).filter(z => z.cardId === CARD_ID && (z.animalCount ?? 0) > 0).length,
    },
  },
})
