import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { getActionFarmOperations } from '../helpers/farmyard-events'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'D104_Cultivator'
const fieldReward = (count: number) => ({
  flow: gainLeaf(CARD_ID, { wood: count, food: count }), sourceCard: CARD_ID,
})

const plowListener: CardListenerRegistration = {
  id: 'D104-cultivator-after-plow',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['plow'],
  handler: () => fieldReward(1),
}

const terrainListener: CardListenerRegistration = {
  id: 'D104-cultivator-after-terrain-field',
  cardIds: [CARD_ID],
  phases: ['after'],
  events: ['farm.terrainChanged'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const fields = getActionFarmOperations(context)?.flatMap(operation =>
      operation.kind === 'terrain' && operation.playerId === context.player.id
        ? operation.terrainChanges.filter(change => change.fieldCreated) : [])
    if (fields?.length) return fieldReward(fields.length)
  },
}

const cardImpl = {
  listeners: [plowListener, terrainListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D104_Cultivator = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Cultivator',
    deck: 'D',
    number: 104,
    category: 'GOODS_PROVIDER',
    desc: ['For each new <FIELD> tile you get, you also get 1 <WOOD> and 1 <FOOD>.'],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const D104_Cultivator_impl = D104_Cultivator.impl
