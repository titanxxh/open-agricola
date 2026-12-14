import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { payGainNode } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'D101_SugarBaker'
const listener: CardListenerRegistration = {
  id: 'D101-sugar-baker-after-place-farmer',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: ['grain-utilization'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.space?.id !== 'grain-utilization') return
    return payGainNode({
      cardId: CARD_ID,
      cost: { food: 1 },
      gain: { score: 1 },
      followUp: [{
        type: 'leaf',
        actionId: 'special-effect',
        sourceCard: CARD_ID,
        params: {
          kind: 'add-resource-to-space',
          spaceId: 'grain-utilization',
          resource: 'food',
          amount: 1,
        },
      }],
    })
  },
}

const collectFood: CardListenerRegistration = {
  id: 'D101-sugar-baker-before-space-use',
  cardIds: [CARD_ID],
  phases: ['before'],
  beforeAdmission: 'afterCollect',
  actionSpaces: ['grain-utilization'],
  scope: 'any',
  handler: context => {
    if (context.space?.id !== 'grain-utilization' || (context.space.resources.food ?? 0) <= 0) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'collect',
        sourceCard: CARD_ID,
        targetPlayerId: (context.triggerPlayer ?? context.player).id,
        actionContext: { targetSpaceId: 'grain-utilization', resourceTypes: ['food'] },
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [collectFood, listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D101_SugarBaker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Sugar Baker',
    deck: 'D',
    number: 101,
    category: 'POINTS_PROVIDER',
    desc: ['Each time after you use the __Grain Utilization__ action space, you can buy 1 bonus <SCORE> for 1 <FOOD>. Place the <FOOD> on the action space (for the next visitor).'],
    cost: {},
    players: '1+',
    extraVp: true,
  },
  impl: cardImpl,
})

export const D101_SugarBaker_impl = D101_SugarBaker.impl
