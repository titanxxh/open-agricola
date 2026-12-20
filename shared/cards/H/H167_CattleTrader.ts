import { defineOccupationCard } from '../card-source'

export const H167_CattleTrader = defineOccupationCard({
  meta: {
    id: "H167_CattleTrader",
    name: "Cattle Trader",
    deck: "H",
    number: 167,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You immediately get 1 <SHEEP>. Immediately before the Breeding Phase of each Harvest, you can exchange either 1 <SHEEP> for 1 <PIG> or 1 <PIG> for 1 <CATTLE>."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
