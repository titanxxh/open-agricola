import { positionKey } from '../../domain/farm'
import { createEventQuery } from '../../events/query'
import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getLogicalFields } from '../helpers/card-field'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F054_EdibleRoots'

const cardImpl = {
  prerequisiteCheck: p => getLogicalFields(p).length >= 3,
  listeners: [{
    id: CARD_ID + '-last', cardIds: [CARD_ID], actions: ['reap'], phases: ['after'], mandatory: true,
    handler: ctx => {
      const moves = ctx.ownActionEvents ?? ctx.actionEvents ?? []
      const fields = getLogicalFields(ctx.player)
      const occupied = fields.filter(f => f.stacks.some(stack => stack.remaining > 0))
      const plantedTiles = new Set(occupied.map(positionKey))
      const last = new Map<string, boolean>()
      for (const event of createEventQuery(moves).filter('resource.moved')) {
        if (event.type !== 'resource.moved' || event.reason !== 'reap') continue
        const origin = event.from
        if ((origin.kind !== 'card' && origin.kind !== 'field') || origin.playerId !== ctx.player.id) continue
        if (origin.kind === 'card' && !fields.some(f => f.sourceCard === origin.cardId)) continue
        if (origin.kind === 'card' ? occupied.some(f => f.sourceCard === origin.cardId) : plantedTiles.has(positionKey(origin))) continue
        const key = origin.kind === 'card' ? origin.cardId : positionKey(origin)
        last.set(key, event.to.kind === 'player' && event.to.playerId === ctx.player.id)
      }
      if (!moves.length && (ctx.extraData?.trigger as { phase?: string })?.phase === 'harvest') {
        const positions = ctx.state.harvestReapSummary?.[ctx.player.id]?.harvestedPositions ?? []
        for (const pos of positions) {
          const key = positionKey(pos)
          if (!plantedTiles.has(key)) last.set(key, true)
        }
      }
      const food = [...last.values()].filter(Boolean).length
      if (food) return { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, { food }) }
    },
  }],
} satisfies CardImpl

export const F054_EdibleRoots = defineMinorCard({
  meta: {
    id: "F054_EdibleRoots",
    name: "Edible Roots",
    deck: "F",
    number: 54,
    category: "FOOD_PROVIDER",
    desc: ["Each time you harvest the last Good from a <FIELD> and place it in your supply, you get 1 <FOOD>."],
    cost: {},
    prerequisite: "3 Fields",
    implemented: true,
  },
  impl: cardImpl,
})

export const F054_EdibleRoots_impl = F054_EdibleRoots.impl
