import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { FarmTilePosition } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { plowAction } from '../../actions/effects/plow'
import { createSyntheticActionSpace } from '../../domain/space'
import { mutateLogicalFields } from '../helpers/card-field'
import { getActionNewlyUsedTiles } from '../helpers/farmyard-events'
import { payGainFlow } from '../helpers/pay-gain-node'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'

const CARD_ID = 'H091_FieldServant'
const PLANT = 'card_H091_FieldServant_plant'

registerAdHocAction({
  id: PLANT,
  nameKey: 'actions.gain.name',
  descriptionKey: 'actions.gain.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ state, player, actionContext, eventSink }) => {
    const placed = mutateLogicalFields(state, player, { sourceCard: CARD_ID, eventSink })
      .place(actionContext?.tile as FarmTilePosition, 'vegetable', 1)
    return placed.ok ? { type: 'ok' } : { type: 'fail', errorKey: 'log.action' }
  },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundStart: (state, player, context) =>
      player.houseType === 'stone' && evaluateWithReservedResources(state, player, { food: 2 }, (after, payer) => isActionDoableInFlowContext({
        state: after, player: payer, actionHooks: context?.actionHooks, space: createSyntheticActionSpace(CARD_ID), sourceCard: CARD_ID,
        actionId: 'plow', action: plowAction, resolveAction: getActionDefinition,
      }))
        ? payGainFlow({
            cardId: CARD_ID,
            cost: { food: 2 },
            followUp: [{ type: 'leaf', actionId: 'plow', sourceCard: CARD_ID }],
          })
        : undefined,
  },
  listeners: [{
    id: CARD_ID + '-preplanted', cardIds: [CARD_ID], actions: ['plow'], phases: ['immediatelyAfter'],
    handler: context => {
      const [tile] = getActionNewlyUsedTiles(context)
      if (context.sourceCard !== CARD_ID || !tile) return
      return {
        sourceCard: CARD_ID,
        flow: { type: 'leaf', actionId: PLANT, sourceCard: CARD_ID, actionContext: { tile: { row: tile.row, col: tile.col } } },
      }
    },
  }],
} satisfies CardImpl

export const H091_FieldServant = defineOccupationCard({
  meta: {
    id: "H091_FieldServant",
    name: "Field Servant",
    deck: "H",
    number: 91,
    category: "FARM_PLANNER",
    desc: ["Once you live in a Stone House, at the start of each Round, you can pay 2 <FOOD> to plow 1 <FIELD>, which comes preplanted with 1 <VEGETABLE> (instead of 2)."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
