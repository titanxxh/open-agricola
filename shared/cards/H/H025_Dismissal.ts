import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { EventSink } from '../../contract/events'
import type { ActionExecutionResult, ActionFlow, ActionSpace, GameState, PlayerState } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { completeMinorCardPass } from '../../actions/helpers/minor-card-passing'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import { otherOccupiedSpaceGrants } from '../../actions/helpers/placement-availability'
import { readCardExtraData } from '../helpers/card-state'
import { getRoundPlacementOrder } from '../helpers/round-placement'
import { returnCardToBoard } from '../helpers/return-card'

const CARD_ID = 'H025_Dismissal'
const HAND_OVER = 'card_H025_Dismissal_hand-over'

const occupants = (state: GameState, player: PlayerState, space: ActionSpace) =>
  state.players.filter(other => other.id !== player.id && space.takenBy.some(worker => worker.playerId === other.id))
const recipients = (state: GameState, player: PlayerState) => {
  const space = state.actionSpaces.find(({ id }) => id === getRoundPlacementOrder(player).at(-1))
  return player.minorPlayed.includes(CARD_ID) && space ? occupants(state, player, space) : []
}
const handOver = (state: GameState, player: PlayerState, recipientId: string, eventSink?: EventSink): ActionExecutionResult => {
  const recipient = recipients(state, player).find(({ id }) => id === recipientId)
  if (!recipient) return { type: 'fail', errorKey: 'log.actionFail' }
  returnCardToBoard(player, CARD_ID)
  completeMinorCardPass({ state: { players: [player, recipient] }, player, cardId: CARD_ID, sourceActionId: HAND_OVER, sourceCardId: CARD_ID, eventSink })
  return { type: 'ok' }
}

registerAdHocAction({
  id: HAND_OVER,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player) => recipients(state, player).length > 0,
  execute: ({ state, player, eventSink }) => {
    const options = recipients(state, player)
    if (options.length === 1) return handOver(state, player, options[0]!.id, eventSink)
    return {
      type: 'request', promptKey: 'ui.interactionFlowSelect',
      request: { kind: 'choice', options: options.map(({ id, name }) => ({ value: id, labelKey: 'ui.targetFarm.partner', labelParams: { player: name } })) },
    }
  },
  resolveChoice: ({ state, player, eventSink }, choice) => handOver(state, player, choice, eventSink),
})
const cost: ActionFlow = { type: 'leaf', actionId: HAND_OVER, sourceCard: CARD_ID }
const pending = (value: string | null): ActionFlow => ({
  type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', params: { kind: 'set-extra-data', key: 'pendingSpace', value },
})

const cardImpl = {
  listeners: [
    {
      id: `${CARD_ID}-occupied`, cardIds: [CARD_ID], actions: ['place-farmer'], phases: ['computeArgs'],
      handler: ({ state, player }) => ({
        sourceCard: CARD_ID, occupiedSpaceCost: cost, extraData: { settlesOccupiedSpaceCosts: true },
        extraOptions: state.actionSpaces.filter(space => space.id !== 'meeting-place' && occupants(state, player, space).length)
          .map(space => ({ value: OCCUPIED_SPACE_CHOICE_PREFIX + space.id, labelKey: space.nameKey, sourceCard: CARD_ID })),
      }),
    },
    {
      id: `${CARD_ID}-hand-over`, cardIds: [CARD_ID], actionSpaces: 'all', phases: ['before'], mandatory: true, requiresNewPlacement: true,
      handler: ctx => {
        if (!occupants(ctx.state, ctx.player, ctx.space).length) return
        const others = otherOccupiedSpaceGrants(ctx, CARD_ID)
        if (others.some(grant => !grant.occupiedSpaceCost)) return
        return { sourceCard: CARD_ID, flow: others.length ? pending(ctx.space.id) : cost }
      },
    },
    {
      id: `${CARD_ID}-settle`, cardIds: [CARD_ID], actionSpaces: 'all', phases: ['immediatelyAfter'], mandatory: true, requiresNewPlacement: true,
      handler: ctx => {
        if (readCardExtraData(ctx.player, CARD_ID, 'pendingSpace') !== ctx.space.id) return
        const costs = otherOccupiedSpaceGrants(ctx, CARD_ID).flatMap(grant => grant.occupiedSpaceCost ? [grant.occupiedSpaceCost] : [])
        const pay: ActionFlow = costs.length ? { type: 'xor', children: [cost, ...costs] } : cost
        return { sourceCard: CARD_ID, flow: { type: 'seq', children: [pending(null), pay] } }
      },
    },
  ],
} satisfies CardImpl

export const H025_Dismissal = defineMinorCard({
  meta: {
    id: "H025_Dismissal",
    name: "Dismissal",
    deck: "H",
    number: 25,
    category: "ACTIONS_BOOSTER",
    desc: ["Once this card is in play, on your Turn, you can add this card to another player's hand. If you do, you can use an action space occupied by them with one of your People."],
    cost: {},
    implemented: true,
  },
  impl: cardImpl,
})
