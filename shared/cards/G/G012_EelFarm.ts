import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { buildFarmyardCardAnimalZone } from '../../domain/animal-zones'
import { parsePositionKey } from '../../domain/farm'
import { getFarmyardSpaceStates } from '../../domain/farmyard-space-states'
import { farmTokenSelection } from '../helpers/farm-token-selection'

const CARD_ID = 'G012_EelFarm'
const arrow = farmTokenSelection(CARD_ID, { pastureBorder: true })

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (player, zones) => {
      for (const { sourceCardId, spaceKey } of getFarmyardSpaceStates(player)) {
        const farmPosition = parsePositionKey(spaceKey)
        if (sourceCardId === CARD_ID && farmPosition) zones.push(buildFarmyardCardAnimalZone(CARD_ID, { capacity: 1, farmPosition }))
      }
    },
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: ['fishing'], phases: ['before'],
    handler: ({ player }) => {
      if (arrow.candidates(player).length > 0) return { sourceCard: CARD_ID, flow: arrow.flow(player) }
    },
  }],
} satisfies CardImpl

export const G012_EelFarm = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Eel Farm",
    deck: "G",
    number: 12,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Fishing__ accumulation space, mark an unused Farmyard space with an Arrow token. This becomes used, can hold max. 1 Animal, and forms a natural border for Pastures."],
    cost: { clay: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
  },
  impl: cardImpl,
})

export const G012_EelFarm_impl = G012_EelFarm.impl
