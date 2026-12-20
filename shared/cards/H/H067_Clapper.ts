import { defineMinorCard } from '../card-source'

export const H067_Clapper = defineMinorCard({
  meta: {
    id: "H067_Clapper",
    name: "Clapper",
    deck: "H",
    number: 67,
    category: "CROP_PROVIDER",
    desc: ["You immediately get 1 <GRAIN>. Each time you use a __Wish for Children__ action space, add 1 additional <GRAIN> from the general supply to each of your <GRAIN> <FIELD>."],
    cost: { wood: 1 },
    implemented: false,
  },
})
