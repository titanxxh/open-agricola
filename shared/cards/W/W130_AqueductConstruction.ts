import { defineMinorCard } from '../card-source'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { findActionSpaceById } from '../../domain/space'
import type { CardListenerRegistration } from '../card-listeners'
import { canStartAfterFee } from '../helpers/granted-action'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W130_AqueductConstruction'
const DISCARD_STONE = `card_${CARD_ID}_discard-stone`
const FEE = { wood: 1 }

registerAdHocAction({
  id: DISCARD_STONE,
  nameKey: 'actions.special-effect.name',
  descriptionKey: 'actions.special-effect.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ state, params, eventSink }) => {
    const space = findActionSpaceById(state, String(params?.spaceId))
    const stone = space?.resources.stone ?? 0
    if (!space || stone <= 0) return { type: 'fail', errorKey: 'log.actionFail' }
    space.resources.stone = 0
    eventSink?.emit<'resource.moved'>({
      type: 'resource.moved', resources: { stone }, reason: 'discard',
      from: { kind: 'actionSpace', spaceId: space.id }, to: { kind: 'supply' },
    })
    return { type: 'ok' }
  },
})

const listener: CardListenerRegistration = {
  id: 'W130-aqueduct-construction-before-stone-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ state, player, space, actionHooks }) => {
    const stone = space.resources.stone ?? 0
    if ((space.gainPerRound.stone ?? 0) <= 0 || stone <= 0) return
    const canals = { actionId: 'build-canals', actionContext: { exactCost: { max: stone } } }
    if (!canStartAfterFee({ cardId: CARD_ID, fee: FEE, ...canals }, state, player, actionHooks)) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [
          payLeaf({ cardId: CARD_ID, cost: FEE }),
          { type: 'leaf', actionId: DISCARD_STONE, sourceCard: CARD_ID, params: { spaceId: space.id } },
          { type: 'leaf', ...canals, sourceCard: CARD_ID },
        ],
      },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W130_AqueductConstruction = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Aqueduct Construction",
    deck: "W",
    number: 130,
    category: "FARM_PLANNER",
    desc: ["Each time before you use a <STONE> accumulation space, you can pay 1 <WOOD>. If you do, immediately discard all <STONE> from that space and build that many Canals at no additional cost."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W130_AqueductConstruction_impl = W130_AqueductConstruction.impl
