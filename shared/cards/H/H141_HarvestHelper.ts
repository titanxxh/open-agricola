import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { GameState, PlayerState } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { harvestRounds } from '../../contract/state-constants'
import { getLogicalFields, mutateLogicalFields } from '../helpers/card-field'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H141_HarvestHelper'
const MOVE = 'card_H141_HarvestHelper_move'

const grainFields = (state: GameState, player: PlayerState) => state.players.filter(({ id }) => id !== player.id)
  .flatMap(owner => getLogicalFields(owner).flatMap(field => {
    const slot = field.slots.filter(({ stack }) => stack?.kind === 'grain').at(-1)
    return slot ? [{ owner, field, slot: slot.index, value: `${owner.id}/${field.id}` }] : []
  }))

registerAdHocAction({
  id: MOVE,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player) => grainFields(state, player).length > 0,
  execute: ({ state, player }) => ({
    type: 'request', promptKey: 'ui.interactionFlowSelect',
    request: { kind: 'choice', options: [
      ...grainFields(state, player).map(({ owner, field, value }) => field.kind === 'card'
        ? { value, labelKey: 'ui.cardOwner', labelParams: { player: owner.name, cardName: `{card:${field.sourceCard}}` } }
        : {
            value, labelKey: 'ui.interactionFieldChoice', labelParams: { row: field.row + 1, col: field.col + 1 },
            target: { kind: 'farm-cell' as const, playerId: owner.id, positions: [{ row: field.row, col: field.col }] },
          }),
      { value: '__skip__', labelKey: 'ui.interactionDecline' },
    ] },
  }),
  resolveChoice: ({ state, player, eventSink }, choice) => {
    if (choice === '__skip__') return { type: 'ok' }
    const picked = grainFields(state, player).find(({ value }) => value === choice)
    if (!picked) return { type: 'fail', errorKey: 'log.actionFail' }
    const { owner, field, slot } = picked
    const removed = mutateLogicalFields(state, owner, { sourceCard: CARD_ID, eventSink }).remove({ fieldId: field.id, slot }, 1)
    if (!removed.ok) return { type: 'fail', errorKey: 'log.actionFail' }
    return { type: 'flow', flow: { type: 'seq', children: [
      ...(removed.flow ? [{ ...removed.flow, targetPlayerId: owner.id }] : []),
      gainLeaf(CARD_ID, { grain: 1 }),
      { ...gainLeaf(CARD_ID, { food: 2 }), targetPlayerId: owner.id },
      { type: 'leaf', actionId: 'reorganize', sourceCard: CARD_ID, targetPlayerId: owner.id, actionContext: { onlyIfUnplaced: true } },
    ] } }
  },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvestFeedingPhase: (state, player) =>
      harvestRounds.includes(state.round) && grainFields(state, player).length
        ? { type: 'leaf', actionId: MOVE, sourceCard: CARD_ID } : undefined,
  },
} satisfies CardImpl

export const H141_HarvestHelper = defineOccupationCard({
  meta: {
    id: "H141_HarvestHelper",
    name: "Harvest Helper",
    deck: "H",
    number: 141,
    category: "CROP_PROVIDER",
    desc: ["At the start of each regular Feeding Phase, you can move 1 <GRAIN> from another player's <FIELD> to your supply. As compensation, they get 2 <FOOD> from the general supply."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})
