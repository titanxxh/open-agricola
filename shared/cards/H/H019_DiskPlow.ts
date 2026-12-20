import { defineMinorCard } from '../card-source'

export const H019_DiskPlow = defineMinorCard({
  meta: {
    id: "H019_DiskPlow",
    name: "Disk Plow",
    deck: "H",
    number: 19,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Fencing__ action space, you can also plow 1 <FIELD>. This must be orthogonally adjacent to both a newly fenced Pasture space and an existing <FIELD>."],
    cost: { wood: 1 },
    prerequisite: "1 Field tile",
    implemented: false,
  },
})
