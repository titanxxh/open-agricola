import { defineMinorCard } from '../card-source'
import { hasCollectableResources } from '../../actions/effects/collect'
import type { ActionFlow, ActionSpace, GameState } from '../../contract/types'
import { getMillLevel } from '../../domain/mills'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { getActionCanalOperations } from '../helpers/canal-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'W059_WaterWheel'

const ALL_SIDES = 4

const millsGivenTheirFourthCanal = (context: CardListenerContext): string[] =>
  getActionCanalOperations(context).flatMap(({ before, after }) => (after.mills ?? [])
    .map(({ cardId }) => cardId)
    .filter(cardId => getMillLevel(before, cardId) < ALL_SIDES && getMillLevel(after, cardId) === ALL_SIDES))

const effectsOn = (state: GameState, space: ActionSpace, flow: ActionFlow): ActionFlow[] => {
  if (flow.type === 'leaf') {
    const actionContext = { targetSpaceId: space.id, purchaseActionCardId: space.id, ...flow.actionContext }
    if (flow.actionId === 'collect' && !hasCollectableResources({ state, actionContext })) return []
    return [{ ...flow, sourceCard: CARD_ID, actionContext }]
  }
  const children = flow.children.flatMap(child => effectsOn(state, space, child))
  return children.length > 1 ? [{ ...flow, children }] : children
}

const listener: CardListenerRegistration = {
  id: 'W059-water-wheel-immediately-after-canals',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actions: ['build-canals'],
  handler: context => {
    const { state } = context
    const completed = new Set(millsGivenTheirFourthCanal(context))
    const effects = state.actionSpaces.flatMap((space): ActionFlow[] => {
      if (!space.flow || !space.coveredBy || !completed.has(space.coveredBy)) return []
      const flow = JSON.parse(JSON.stringify(space.flow)) as ActionFlow
      return effectsOn(state, space, flow).map(effect => ({ ...effect, choiceLabelKey: space.nameKey }))
    })
    if (effects.length === 0) return
    return {
      sourceCard: CARD_ID,
      flow: { ...(effects.length === 1 ? effects[0]! : { type: 'or', children: effects }), optional: true },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W059_WaterWheel = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Water Wheel",
    deck: "W",
    number: 59,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately after each time you build the 4th Canal next to a Mill, you can use the effects of that Mill's action space."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W059_WaterWheel_impl = W059_WaterWheel.impl
