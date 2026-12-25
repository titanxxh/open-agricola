import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionDefinition } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { positionKey } from '../../domain/farmyard-geometry'
import { createEventQuery } from '../../events/query'
import { getLogicalFields, mutateLogicalFields } from '../helpers/card-field'
import { getActionFarmOperations } from '../helpers/farmyard-events'
import { gainLeaf, payGainActionFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'G121_SoilNutritionist'

const GROW_ACTION_ID = 'card_G121_SoilNutritionist_growSownFields'

type Position = { row: number; col: number }

const growSownFieldsAction: ActionDefinition = {
  id: GROW_ACTION_ID,
  nameKey: 'actions.special-effect.name',
  descriptionKey: 'actions.special-effect.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_, player) => player.occupationPlayed.includes(CARD_ID),
  execute: ({ state, player, params, eventSink }) => {
    const mutations = mutateLogicalFields(state, player, { sourceCard: CARD_ID, eventSink })
    for (const position of (params?.positions ?? []) as Position[]) {
      if (!mutations.grow(position, 1).ok) return { type: 'fail', errorKey: 'log.actionFail' }
    }
    return { type: 'ok' }
  },
}

registerAdHocAction(growSownFieldsAction)

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-plow', cardIds: [CARD_ID], actions: ['plow'], phases: ['after'], mandatory: true,
    handler: ctx => getActionFarmOperations(ctx)?.some(op => op.kind === 'plow' && op.playerId === ctx.player.id)
      ? { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, { clay: 2 }) } : undefined,
  }, {
    id: CARD_ID + '-sow', cardIds: [CARD_ID], actions: ['sow'], phases: ['immediatelyAfter'],
    handler: ctx => {
      const fields = getLogicalFields(ctx.player)
      const slots = new Set(fields.flatMap(field => field.kind === 'card'
        ? field.slots.map(slot => positionKey(slot.tile)) : [positionKey(field)]))
      const positions = createEventQuery(ctx.ownActionEvents ?? ctx.actionEvents ?? []).filter('farm.sown')
        .flatMap(event => event.sows).flatMap(({ location }) =>
          location.kind === 'field' && location.playerId === ctx.player.id && slots.has(positionKey(location))
            ? [{ row: location.row, col: location.col }] : [])
      if (!positions.length || ctx.player.resources.clay < fields.length) return
      return { sourceCard: CARD_ID, flow: { ...payGainActionFlow({
        cardId: CARD_ID, cost: { clay: fields.length },
        followUp: [{ type: 'leaf', actionId: GROW_ACTION_ID, sourceCard: CARD_ID, params: { positions } }],
      }), optional: true } }
    },
  }],
} satisfies CardImpl

export const G121_SoilNutritionist = defineOccupationCard({
  meta: {
    id: "G121_SoilNutritionist",
    name: "Soil Nutritionist",
    deck: "G",
    number: 121,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you plow at least 1 <FIELD>, you get 2 <CLAY>. Each time you sow, you can pay 1 <CLAY> per <FIELD> that you have to add 1 additional Good in each newly sown <FIELD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
