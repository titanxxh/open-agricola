import { defineMinorCard } from '../card-source'
import { isUnconditionalSow } from '../../actions/effects/sow'
import { positionKey } from '../../domain/farmyard-geometry'
import { createEventQuery } from '../../events/query'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { getLogicalFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'W068_FieldHedge'

const sowedGrainInField = ({ ownActionEvents, actionEvents, player }: CardListenerContext): boolean => {
  const fields = new Set(getLogicalFields(player).flatMap(field => [field, ...field.slots.map(({ tile }) => tile)]).map(positionKey))
  return createEventQuery(ownActionEvents ?? actionEvents ?? []).filter('farm.sown').some(({ sows }) =>
    sows.some(({ crop, location }) => crop === 'grain' && location.kind === 'field' && location.playerId === player.id
      && fields.has(positionKey(location))))
}

const listener: CardListenerRegistration = {
  id: 'W068-field-hedge-after-sow',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['sow'],
  requiresTrueAction: true,
  handler: context => {
    if (!isUnconditionalSow(context.actionContext, context.player) || !sowedGrainInField(context)) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'leaf', actionId: 'plant-fruit-trees', sourceCard: CARD_ID, optional: true,
        actionContext: { exactCost: { max: 1 }, autoResolveSingleSelection: true },
      },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W068_FieldHedge = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Field Hedge",
    deck: "W",
    number: 68,
    category: "FARM_PLANNER",
    desc: ["Each time you take an unconditional __Sow__ action to plant <GRAIN> in at least 1 <FIELD>, you can also plant exactly 1 Fruit Tree at no cost."],
    cost: { food: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W068_FieldHedge_impl = W068_FieldHedge.impl
