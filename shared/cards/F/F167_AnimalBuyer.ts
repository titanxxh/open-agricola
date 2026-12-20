import { defineOccupationCard } from '../card-source'

export const F167_AnimalBuyer = defineOccupationCard({
  meta: {
    id: "F167_AnimalBuyer",
    name: "Animal Buyer",
    deck: "F",
    number: 167,
    category: "LIVESTOCK_PROVIDER",
    desc: ["At the end of the Field Phase of each Harvest, you can buy 1 or 2 Animals, paying 2/3/4 <FOOD> per <SHEEP>/<PIG>/<CATTLE>."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
