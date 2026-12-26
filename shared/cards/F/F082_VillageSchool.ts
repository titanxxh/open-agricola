import { defineMinorCard } from '../card-source'
import { villageSchoolImpl } from '../helpers/village-school'

export const F082_VillageSchool = defineMinorCard({
  meta: {
    id: "F082_VillageSchool",
    name: "Village School",
    deck: "F",
    number: 82,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Once per Turn, when paying a cost, you can discard 1 card from your hand to pay 1 Building Resource of your choice less."],
    cost: { stone: 1, reed: 1 },
    vp: 1,
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: true,
  },
  impl: villageSchoolImpl('F082_VillageSchool'),
})
