import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { findActionSpaceByWorker, removeWorkerRef } from '../../domain/space'
import { getWorkersHeldOnCard, holdWorkersOnCard } from '../helpers/card-held-workers'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F067_GardenersBothy'
const MOVE = 'card_F067_GardenersBothy_move'
const REWARDS: Record<string, { grain: number } | { vegetable: number }> = { farmland: { grain: 1 }, cultivation: { vegetable: 1 } }

registerAdHocAction({
  id: MOVE,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) => typeof context?.params?.workerId === 'string'
    && findActionSpaceByWorker(state, player.id, context.params.workerId) !== undefined,
  execute: ({ state, player, params, eventSink }) => {
    const workerId = String(params?.workerId)
    const space = findActionSpaceByWorker(state, player.id, workerId)
    if (!space || !removeWorkerRef(state, space, player.id, workerId)) return { type: 'fail', errorKey: 'log.actionFail' }
    holdWorkersOnCard(player, CARD_ID, [...getWorkersHeldOnCard(player, CARD_ID), workerId])
    eventSink?.emit<'action.detailLogged'>({
      type: 'action.detailLogged', playerId: player.id, actionId: 'recall-placed-worker', detailParts: {},
      trigger: { workerMoveToCard: { workerId, fromSpaceId: space.id, cardId: CARD_ID } },
    })
    return { type: 'ok' }
  },
})

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: Object.keys(REWARDS), phases: ['immediatelyAfter'],
    handler: ({ state, player, space, actionSpaceUse }) => {
      const reward = space && REWARDS[space.id]
      const workerId = actionSpaceUse?.personUse?.workerId
      if (!reward || !workerId || findActionSpaceByWorker(state, player.id, workerId)?.id !== space.id) return
      return { sourceCard: CARD_ID, flow: { type: 'seq', optional: true, children: [
        { type: 'leaf', actionId: MOVE, sourceCard: CARD_ID, params: { workerId } }, gainLeaf(CARD_ID, reward),
      ] } }
    },
  }],
} satisfies CardImpl

export const F067_GardenersBothy = defineMinorCard({
  meta: {
    id: "F067_GardenersBothy",
    name: "Gardener's Bothy",
    deck: "F",
    number: 67,
    category: "CROP_PROVIDER",
    desc: ["Immediately after each time you use the __Farmland__/__Cultivation__ action space, you can move that Person to this card to get 1 <GRAIN>/<VEGETABLE>."],
    cost: { wood: 2, reed: 1 },
    vp: 1,
    implemented: true,
  },
  presentation: { heldWorker: true },
  impl: cardImpl,
})
