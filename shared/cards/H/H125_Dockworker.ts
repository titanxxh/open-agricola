import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H125_Dockworker'

const cardImpl = {} satisfies CardImpl

export const H125_Dockworker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Dockworker",
    deck: "H",
    number: 125,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At any time, you can exchange 3 <WOOD>, 2 <CLAY>, 2 <REED>, 2 <STONE>, or 2 <GRAIN> for your choice of 1 <GRAIN> or 1 Building Resource of your choice."],
    cost: {},
    players: "1+",
    exchanges: [
      { from: { wood: 3 }, to: { grain: 1 }, triggers: ['anytime'] },
      { from: { wood: 3 }, to: { clay: 1 }, triggers: ['anytime'] },
      { from: { wood: 3 }, to: { reed: 1 }, triggers: ['anytime'] },
      { from: { wood: 3 }, to: { stone: 1 }, triggers: ['anytime'] },
      { from: { clay: 2 }, to: { grain: 1 }, triggers: ['anytime'] },
      { from: { clay: 2 }, to: { wood: 1 }, triggers: ['anytime'] },
      { from: { clay: 2 }, to: { reed: 1 }, triggers: ['anytime'] },
      { from: { clay: 2 }, to: { stone: 1 }, triggers: ['anytime'] },
      { from: { reed: 2 }, to: { grain: 1 }, triggers: ['anytime'] },
      { from: { reed: 2 }, to: { wood: 1 }, triggers: ['anytime'] },
      { from: { reed: 2 }, to: { clay: 1 }, triggers: ['anytime'] },
      { from: { reed: 2 }, to: { stone: 1 }, triggers: ['anytime'] },
      { from: { stone: 2 }, to: { grain: 1 }, triggers: ['anytime'] },
      { from: { stone: 2 }, to: { wood: 1 }, triggers: ['anytime'] },
      { from: { stone: 2 }, to: { clay: 1 }, triggers: ['anytime'] },
      { from: { stone: 2 }, to: { reed: 1 }, triggers: ['anytime'] },
      { from: { grain: 2 }, to: { wood: 1 }, triggers: ['anytime'] },
      { from: { grain: 2 }, to: { clay: 1 }, triggers: ['anytime'] },
      { from: { grain: 2 }, to: { reed: 1 }, triggers: ['anytime'] },
      { from: { grain: 2 }, to: { stone: 1 }, triggers: ['anytime'] },
    ],
  },
  impl: cardImpl,
})

export const H125_Dockworker_impl = H125_Dockworker.impl
