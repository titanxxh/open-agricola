import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'
import type { PaymentPurpose } from '../../contract/events'
import { readCardExtraData } from '../helpers/card-state'
import { sumActualPaidResource } from '../helpers/event-provenance'

const CARD_ID = 'H120_Brickmaker'
const OWED_KEY = 'clayOwed'
const ITEMS: readonly PaymentPurpose[] = ['construct', 'renovation', 'major-improvement', 'minor-improvement']
const clayBack = (paid: number) => paid >= 5 ? 3 : paid >= 4 ? 2 : paid >= 2 ? 1 : 0

const listener: CardListenerRegistration = {
  id: `${CARD_ID}-after-pay`,
  cardIds: [CARD_ID],
  actions: ['pay'],
  phases: ['after'],
  mandatory: true,
  handler: ({ player, ownActionEvents, actionEvents, transactionEvents }) => {
    const back = clayBack(sumActualPaidResource(ownActionEvents ?? actionEvents ?? transactionEvents, 'clay',
      event => event.actorPlayerId === player.id && ITEMS.includes(event.paymentFor)))
    if (back === 0) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'leaf',
        actionId: 'special-effect',
        sourceCard: CARD_ID,
        params: { kind: 'set-extra-data', key: OWED_KEY, value: (readCardExtraData<number>(player, CARD_ID, OWED_KEY) ?? 0) + back },
      },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    timedRules: [{
      key: 'clay-refund',
      at: { kind: 'card-positive', fact: OWED_KEY, clock: 'current-turn', phase: 'onEndTurn' },
      body: { kind: 'operation', operation: { kind: 'card-fact-refund', fact: OWED_KEY, divisor: 1, resource: 'clay' } },
    }],
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H120_Brickmaker = defineOccupationCard({
  meta: {
    id: "H120_Brickmaker",
    name: "Brickmaker",
    deck: "H",
    number: 120,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the end of each Turn in which you paid at least 2/4/5 <CLAY> for one Item, you get 1/2/3 <CLAY> back."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H120_Brickmaker_impl = H120_Brickmaker.impl
