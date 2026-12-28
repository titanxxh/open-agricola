import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getPlowableTiles } from '../../actions/effects/plow'
import { validatePlowSelection } from '../../domain/farmyard'
import { collectLockedFarmTileKeys } from '../card-effects'
import { payLeaf } from '../helpers/pay-gain-node'
import type { PlayerState } from '../../contract/types'
import type { CardListenerRegistration } from '../card-listeners'
import { canStartGrantedAction } from '../helpers/granted-action'

const CARD_ID = 'G002_BorrowedPlow'

const firstTiles = (p: PlayerState) => {
  const locked = collectLockedFarmTileKeys(p)
  return getPlowableTiles(p).filter(tile => {
    const first = validatePlowSelection(p, tile, locked)
    return first.ok && getPlowableTiles(first.player).length > 0
  })
}

const PLOW_FOOD_PRICES = [0, 1, 2, 3]
const PLOW = { cardId: CARD_ID, actionId: 'plow', actionContext: { trueAction: false } }

const keepPlowFood: CardListenerRegistration = {
  id: 'G2-borrowed-plow-keep-plow-food',
  cardIds: [CARD_ID],
  zones: ['hand'],
  actions: ['improvement'],
  phases: ['isDoable'],
  handler: ({ state, player, choice, actionHooks }) => {
    if (choice !== CARD_ID) return
    const food = PLOW_FOOD_PRICES.find((price) => canStartGrantedAction(PLOW, state,
      { ...player, resources: { ...player.resources, food: price } }, actionHooks))
    if (food === undefined) return { doable: false }
    if (food > 0) return { reserveResources: { food } }
  },
}

const cardImpl = {
  listeners: [keepPlowFood],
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
