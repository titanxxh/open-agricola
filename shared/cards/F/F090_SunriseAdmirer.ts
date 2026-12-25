import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { createSyntheticActionSpace } from '../../domain/space'
import { getActionDefinition } from '../../actions/index'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { plowAction } from '../../actions/effects/plow'
import { getFarmyardTilePositions } from '../../domain/farmyard-geometry'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { payGainActionFlow } from '../helpers/pay-gain-node'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import type { PlayerState } from '../../contract/types'

const CARD_ID = 'F090_SunriseAdmirer'

const farthestTiles = (player: PlayerState) => {
  const tiles = getFarmyardTilePositions(player)
  const distance = (col: number) => Math.min(...player.roomTiles.map(room => Math.abs(room.col - col)))
  const farthest = Math.max(...tiles.map(tile => distance(tile.col)))
  return tiles.filter(tile => distance(tile.col) === farthest)
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => writeCardExtraData(player, CARD_ID, 'playedRound', state.round),
    onRoundStart: (state, player, context) => {
      const played = readCardExtraData<number>(player, CARD_ID, 'playedRound')
      if (played === undefined || state.round <= played || state.round > played + 3) return
      const actionContext = { allowedTiles: farthestTiles(player) }
      if (!evaluateWithReservedResources(state, player, { food: 2 }, (s, p) => isActionDoableInFlowContext({
        state: s, player: p, actionHooks: context?.actionHooks, space: createSyntheticActionSpace(CARD_ID), sourceCard: CARD_ID,
        actionContext, actionId: 'plow', action: plowAction, resolveAction: getActionDefinition,
      }))) return { type: 'leaf', actionId: 'emit-choice', sourceCard: CARD_ID, params: {
        options: [{ value: 'discard', labelKey: 'actions.special-effect.return-card-to-board.name' }],
      } }
      return { ...payGainActionFlow({
        cardId: CARD_ID, cost: { food: 2 },
        followUp: [{ type: 'leaf', actionId: 'plow', sourceCard: CARD_ID, actionContext }],
      }), optional: true }
    },
    resolveChoice: (_, player, value) => {
      if (value === 'discard') player.occupationPlayed = player.occupationPlayed.filter(id => id !== CARD_ID)
    },
  },
} satisfies CardImpl

export const F090_SunriseAdmirer = defineOccupationCard({
  meta: {
    id: "F090_SunriseAdmirer",
    name: "Sunrise Admirer",
    deck: "F",
    number: 90,
    category: "FARM_PLANNER",
    desc: ["At the start of each of the next 3 Rounds, you can plow 1 <FIELD> for 2 <FOOD> if you place it in the column farthest from your House, if possible. Otherwise, discard this card."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
