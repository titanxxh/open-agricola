import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getPlowableTiles } from '../../actions/effects/plow'
import { validatePlowSelection } from '../../domain/farmyard'
import { collectLockedFarmTileKeys } from '../card-effects'
import { payLeaf } from '../helpers/pay-gain-node'
import type { PlayerState } from '../../contract/types'

const CARD_ID = 'G002_BorrowedPlow'

const firstTiles = (p: PlayerState) => {
  const locked = collectLockedFarmTileKeys(p)
  return getPlowableTiles(p).filter(tile => {
    const first = validatePlowSelection(p, tile, locked)
    return first.ok && getPlowableTiles(first.player).length > 0
  })
}

const cardImpl = {
  prerequisiteCheck: p => p.resources.wood >= 1 && firstTiles(p).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: ({ players }, p) => {
      const right = players[(players.findIndex(q => q.id === p.id) + players.length - 1) % players.length]!
      const plow = { type: 'leaf' as const, actionId: 'plow', sourceCard: CARD_ID, actionContext: { trueAction: false } }
      return { type: 'seq', children: [
        right.id === p.id ? payLeaf({ cardId: CARD_ID, cost: { wood: 1 } }) : {
          type: 'leaf', actionId: 'gain', sourceCard: CARD_ID, params: { wood: 1, payerId: p.id, recipientPlayerId: right.id },
        },
        { ...plow, actionContext: { ...plow.actionContext, allowedTiles: firstTiles(p) } },
        plow,
      ] }
    },
  },
} satisfies CardImpl

export const G002_BorrowedPlow = defineMinorCard({
  meta: {
    id: "G002_BorrowedPlow",
    name: "Borrowed Plow",
    deck: "G",
    number: 2,
    category: "FARM_PLANNER",
    desc: ["Immediately pay 1 <WOOD> to the player on your right to plow 2 <FIELD>."],
    cost: { food: 3 },
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    passing: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const G002_BorrowedPlow_impl = G002_BorrowedPlow.impl
