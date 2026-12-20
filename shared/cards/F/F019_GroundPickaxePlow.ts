import { defineMinorCard } from '../card-source'

export const F019_GroundPickaxePlow = defineMinorCard({
  meta: {
    id: "F019_GroundPickaxePlow",
    name: "Ground Pickaxe Plow",
    deck: "F",
    number: 19,
    category: "FARM_PLANNER",
    desc: ["Once this game, when you use the __Farmland__ or __Cultivation__ action space, you can place 1 <WOOD> from your supply on 1 or 2 adjacent action spaces to plow 1 or 2 additional <FIELD>, respectively."],
    cost: { wood: 1 },
    implemented: false,
  },
})
