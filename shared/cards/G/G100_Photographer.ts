import { defineOccupationCard } from '../card-source'

export const G100_Photographer = defineOccupationCard({
  meta: {
    id: "G100_Photographer",
    name: "Photographer",
    deck: "G",
    number: 100,
    category: "POINTS_PROVIDER",
    desc: ["Each time you take a __Family Growth__ action or renovate your House, you also get 1 <SCORE> (not retroactively)."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
