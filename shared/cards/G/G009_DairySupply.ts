import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { GameState } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G009_DairySupply'

const isOccupied = (state: GameState, spaceId: string) =>
  state.actionSpaces.some(space => space.id === spaceId && space.takenBy.length > 0)

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state) => {
      const sheep = isOccupied(state, 'fishing') ? 1 : 0
      const cattle = isOccupied(state, 'sheep-market') ? 1 : 0
      if (sheep + cattle === 0) return
      return gainLeaf(CARD_ID, {
        ...(sheep ? { sheep } : {}),
        ...(cattle ? { cattle } : {}),
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G009_DairySupply = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Dairy Supply",
    deck: "G",
    number: 9,
    category: "LIVESTOCK_PROVIDER",
    desc: ["If the __Fishing__ accumulation space is occupied, you immediately get 1 <SHEEP>. If the __Sheep Market__ accumulation space is occupied, you immediately get 1 <CATTLE>."],
    cost: { food: 1 },
    passing: true,
  },
  impl: cardImpl,
})

export const G009_DairySupply_impl = G009_DairySupply.impl
