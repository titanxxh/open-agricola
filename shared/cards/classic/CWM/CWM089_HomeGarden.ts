import { defineMinorCard } from '../../card-source'
import type { CardImpl } from '../../registry'
import { futureMeeplesNode } from '../../../actions/effects/internal/future-meeples'
import { createEventQuery } from '../../../events/query'
import type { CardListenerContext } from '../../card-listeners'
import { readCardExtraData } from '../../helpers/card-state'
import { getRoundPlacementDetails } from '../../helpers/round-placement'
import { readTurnScopeToken } from '../../helpers/turn-token'
import type { GameState, PlayerState } from '../../../contract/types'

const CARD_ID = 'CWM089_HomeGarden'
const RENOVATED_KEY = 'renovated'

const schedule = (state: GameState, player: PlayerState) => ({
  ...futureMeeplesNode({
    cardId: CARD_ID,
    playerId: player.id,
    entries: [1, 2, 3]
      .map((offset) => state.round + offset)
      .filter((round) => round <= 14)
      .map((round) => ({ round, resources: { food: 1 } })),
  }),
  sourceCard: CARD_ID,
})
const personAction = (player: PlayerState): string | undefined => {
  const turn = readTurnScopeToken(player)
  return turn === undefined ? undefined : `${turn}:${getRoundPlacementDetails(player).length}`
}
const renovated = ({ actionEvents, player }: CardListenerContext) =>
  createEventQuery(actionEvents ?? []).has('farm.renovated', event => event.playerId === player.id)
const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const action = personAction(player)
      if (action !== undefined && readCardExtraData(player, CARD_ID, RENOVATED_KEY) === action) return schedule(state, player)
    },
  },
  listeners: [
    {
      id: CARD_ID + '-renovated',
      cardIds: [CARD_ID],
      zones: ['hand'],
      actions: ['renovate-house'],
      phases: ['after'],
      mandatory: true,
      handler: (context) => {
        const action = personAction(context.player)
        if (action === undefined || !renovated(context)) return
        return {
          sourceCard: CARD_ID,
          countCardUse: false,
          flow: {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: { kind: 'set-extra-data', key: RENOVATED_KEY, value: action, silent: true },
          },
        }
      },
    },
    {
      id: CARD_ID + '-renovation',
      cardIds: [CARD_ID],
      actions: ['renovate-house'],
      phases: ['after'],
      handler: (context) =>
        renovated(context) ? { sourceCard: CARD_ID, flow: schedule(context.state, context.player) } : undefined,
    },
  ],
} satisfies CardImpl

export const CWM089_HomeGarden = defineMinorCard({
  meta: {
    id: 'CWM089_HomeGarden',
    name: "Home Garden",
    deck: 'CWM',
    number: 89,
    desc: ["Each time you renovate, place 1 <FOOD> on each of the next 3 round spaces. Also do this when you play this card if you already renovated during the same person’s action. At the start of each of those rounds, take the <FOOD>."],
    cost: {
      wood: 1,
    },
    vp: 0,
    prerequisite: "",
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM089.png',
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const CWM089_HomeGarden_impl = CWM089_HomeGarden.impl
