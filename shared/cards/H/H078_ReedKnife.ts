import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { createEventQuery } from '../../events/query'
import type { CardListenerContext } from '../card-listeners'
import { sumActualPaidResource } from '../helpers/event-provenance'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'

const CARD_ID = 'H078_ReedKnife'

const schedule = (ctx: CardListenerContext) => {
  const entries = [{ food: 1 }, { food: 1 }, { reed: 1 }].map((resources, i) => ({
    round: ctx.state.round + i + 1, resources,
  })).filter(e => e.round <= 14)
  if (entries.length) return { sourceCard: CARD_ID, flow: futureMeeplesNode({ cardId: CARD_ID, playerId: ctx.player.id, entries }) }
}

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-pay', cardIds: [CARD_ID], actions: ['pay', 'exchange'], phases: ['after'], mandatory: true,
    handler: ctx => {
      const events = ctx.ownActionEvents ?? ctx.actionEvents ?? []
      if (ctx.actionId === 'exchange') {
        if (createEventQuery(events).filter('resource.exchanged').some(event =>
          event.paidFrom.kind === 'player' && event.paidFrom.playerId === ctx.player.id && (event.paid.reed ?? 0) >= 2)) return schedule(ctx)
      } else if (sumActualPaidResource(events, 'reed') >= 2) return schedule(ctx)
    },
  }, {
    id: CARD_ID + '-discard', cardIds: [CARD_ID], events: ['resource.moved'], phases: ['after'], mandatory: true,
    handler: ctx => {
      const events = ctx.ownActionEvents ?? ctx.actionEvents ?? []
      if (createEventQuery(events).filter('resource.moved').some(e =>
        e.reason === 'discard' && e.from.kind === 'player' && e.from.playerId === ctx.player.id && (e.resources.reed ?? 0) >= 2)) return schedule(ctx)
    },
  }],
} satisfies CardImpl

export const H078_ReedKnife = defineMinorCard({
  meta: {
    id: "H078_ReedKnife",
    name: "Reed Knife",
    deck: "H",
    number: 78,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you pay or discard at least 2 <REED>, place 1 <FOOD>, 1 <FOOD>, and 1 <REED> on the next 3 Round spaces (in that order). At the start of these Rounds, you get the Good."],
    cost: { wood: 1 },
    implemented: true,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const H078_ReedKnife_impl = H078_ReedKnife.impl
