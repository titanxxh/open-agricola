import { defineOccupationCard } from '../card-source'

export const H085_VillageBeauty = defineOccupationCard({
  meta: {
    id: "H085_VillageBeauty",
    name: "Village Beauty",
    deck: "H",
    number: 85,
    category: "FARM_PLANNER",
    desc: ["At any time, you can pay 3 <FOOD> to take a __Family Growth with Room Only__ action, without placing a Person. (If you do, the new Person is still considered a Newborn.)"],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
