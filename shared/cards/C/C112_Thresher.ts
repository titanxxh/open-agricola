import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { payGainNode } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'C112_Thresher'
const TRIGGER_SPACE_IDS = ['grain-utilization', 'farmland', 'cultivation']

const beforeListener: CardListenerRegistration = {
  id: 'C112-thresher-before-place-farmer',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: TRIGGER_SPACE_IDS,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if ((context.player.resources.food ?? 0) < 1) return
    return payGainNode({
      cardId: CARD_ID,
      cost: { food: 1 },
      gain: { grain: 1 },
    })
  },
}

const isDoableListener: CardListenerRegistration = {
  id: 'C112-thresher-isdoable-sow',
  cardIds: [CARD_ID],
  phases: ['isDoable' as ActionHookPhase],
  actions: ['sow'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.doable) return
    if (context.actionContext?.skipBeforeTriggers === true) return
    if ((context.player.resources.food ?? 0) < 1) return
    return { doable: true }
  },
}

const cardImpl = {
  listeners: [beforeListener, isDoableListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C112_Thresher = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Thresher',
    deck: 'C',
    number: 112,
    category: 'CROP_PROVIDER',
    desc: [
        'Immediately before each time you use the __Grain Utilization__, __Farmland__, or __Cultivation__ action space, you can buy 1 <GRAIN> for 1 <FOOD>.',
      ],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const C112_Thresher_impl = C112_Thresher.impl
