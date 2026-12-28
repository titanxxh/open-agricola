import { defineOccupationCard } from '../card-source'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import { describeFutureSchedule } from '../../actions/future-schedule'
import type { ActionDefinition, ActionFlow, FutureMeepleRequest, GameState, PlayerState } from '../../contract/types'
import { goodsForState } from '../helpers/goods'
import { countOccupations } from '../helpers/prerequisites'
import type { CardImpl } from '../registry'

const CARD_ID = 'G138_EmployeeOfTheMonth'
const PLACE_ACTION = `card_${CARD_ID}_place`

const placeLeaf = (placed: readonly string[], total: number): ActionFlow => ({
  type: 'leaf',
  actionId: PLACE_ACTION,
  sourceCard: CARD_ID,
  params: { placed, total },
})

const requestFor = (state: GameState, player: PlayerState, placed: number, good: string): FutureMeepleRequest => ({
  cardId: CARD_ID,
  playerId: player.id,
  entries: [{ round: state.round + placed + 1, resources: { [good]: 1 } }],
})

const remainingGoods = (state: GameState, params?: Record<string, unknown>) => {
  const placed = (params?.placed as string[] | undefined) ?? []
  return { placed, goods: goodsForState(state).filter(good => !placed.includes(good)) }
}

const placeAction: ActionDefinition = {
  id: PLACE_ACTION,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.desc`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ state, player, params }) => {
    const { placed, goods } = remainingGoods(state, params)
    return {
      type: 'request',
      request: {
        kind: 'choice',
        options: goods.map(good => ({
          value: good,
          labelKey: `resources.${good}`,
          sourceCard: CARD_ID,
          effectPreview: describeFutureSchedule(state.round, requestFor(state, player, placed.length, good)),
        })),
      },
    }
  },
  resolveChoice: ({ state, player, params }, choice) => {
    const { placed, goods } = remainingGoods(state, params)
    if (!goods.some(good => good === choice)) return { type: 'fail', errorKey: 'log.actionFail', recoverable: true }
    const total = Number(params?.total)
    const place = { ...futureMeeplesNode(requestFor(state, player, placed.length, choice)), sourceCard: CARD_ID }
    return {
      type: 'flow',
      flow: placed.length + 1 < total
        ? { type: 'seq', children: [place, placeLeaf([...placed, choice], total)] }
        : place,
    }
  },
}
registerAdHocAction(placeAction)

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const playedBefore = countOccupations(player) - (player.occupationPlayed.includes(CARD_ID) ? 1 : 0)
      const total = Math.min(playedBefore, 14 - state.round, goodsForState(state).length)
      return total > 0 ? placeLeaf([], total) : undefined
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G138_EmployeeOfTheMonth = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Employee of the Month",
    deck: "G",
    number: 138,
    category: "GOODS_PROVIDER",
    desc: ["Place different Goods on each of the next Round spaces, up to the number of Occupations you have played before this one. At the start of these Rounds, you get the respective Good."],
    cost: {},
    players: "3+",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const G138_EmployeeOfTheMonth_impl = G138_EmployeeOfTheMonth.impl
