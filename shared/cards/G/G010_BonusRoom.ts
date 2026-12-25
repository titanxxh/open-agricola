import { defineMinorCard } from '../card-source'
import { ALL_ANIMAL_KEYS } from '../../contract/animals'
import { getLogicalFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'G010_BonusRoom'

const cardImpl = {
  prerequisiteCheck: player => player.pastures.length >= 1
    && ALL_ANIMAL_KEYS.reduce((sum, animal) => sum + (player.resources[animal] ?? 0), 0) >= 2
    && getLogicalFields(player).some(field => field.stacks.length > 0),
  effect: {
    id: CARD_ID,
    computeExtraRoomCapacity: player => player.minorPlayed.includes(CARD_ID) ? 1 : 0,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G010_BonusRoom = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Bonus Room",
    deck: "G",
    number: 10,
    category: "FARM_PLANNER",
    desc: ["This card provides room for one Person."],
    cost: { wood: 1, reed: 1, clay: 1 },
    prerequisite: "2 Animals, 1 Pasture, 1 planted Field",
  },
  impl: cardImpl,
})

export const G010_BonusRoom_impl = G010_BonusRoom.impl
