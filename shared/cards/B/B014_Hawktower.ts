import { defineMinorCard } from '../card-source'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import type { TimedRule } from '../../contract/rule-plans'
import { timedEventFlow } from '../timed-rule-obligations'
import type { CardImpl } from '../registry'

const CARD_ID = 'B014_Hawktower'

const timedRules = [{
  retainAfterCardLeaves: true,
  key: 'free-stone-room',
  at: { kind: 'future-source', phase: 'afterReceive' },
  body: {
    kind: 'condition', condition: { kind: 'house-type', houseType: 'stone' },
    body: { kind: 'optional', body: {
      kind: 'action', actionId: 'construct', policy: { maxRooms: 1, exactCost: {}, trueAction: false },
    } },
  },
}] satisfies readonly TimedRule[]

const cardImpl = {
  listeners: [{
    id: 'B14-hawktower-after-receive',
    cardIds: [CARD_ID],
    phases: ['after'],
    actions: ['receive'],
    handler: context => {
      const flow = timedEventFlow(context, CARD_ID, timedRules, 'afterReceive')
      return flow ? { flow, sourceCard: CARD_ID } : undefined
    },
  }],
  prerequisiteCheck: (_player, state) => {
    if (!state) return true
    return state.round <= 7
  },
  effect: {
  id: CARD_ID,
  timedRules,
  onBuy: (state, player) => {
    return queueFutureMeeplesFlow(state, {
      cardId: CARD_ID,
      playerId: player.id,
      entries: [{ round: 12, roomType: 'stone' }],
    })
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B014_Hawktower = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Hawktower',
    deck: 'B',
    number: 14,
    category: 'FARM_PLANNER',
    desc: ['Place a <STONE> room on round space 12. If you live in a stone house at the start of the round, you can build the <STONE> room at no cost. Otherwise, discard the <STONE> room.'],
    cost: { clay: 2 },
    prerequisite: 'Play in Round 7 or Before',
  },
  impl: cardImpl,
})

export const B014_Hawktower_impl = B014_Hawktower.impl
