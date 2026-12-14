import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { optionalSecondPlow } from '../helpers/paired-plow'
import { getActionNewlyUsedTiles } from '../helpers/farmyard-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'E017_SkimmerPlow'

const availablePlowUseId = ({ state, player, space }: CardListenerContext): string | undefined => {
  for (let i = state.events.length - 1; i >= 0; i--) {
    const event = state.events[i]!
    if (event.actorPlayerId !== player.id) continue
    if (event.type === 'actionSpace.useStarted' && event.spaceId === space.id) return event.useId
    if (event.type === 'farm.fieldPlowed' && event.sourceCardId === CARD_ID && event.sourceActionId === space.id) return
  }
}

const listener: CardListenerRegistration = {
  id: 'E17-skimmer-plow-after-space-plow',
  previousIds: ['E17-skimmer-plow-before-place-farmer'],
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  mandatory: true,
  actions: ['plow'],
  handler: context => {
    const spaceId = context.space.id
    if (spaceId !== 'farmland' && spaceId !== 'cultivation') return
    if (context.phase === 'before') {
      return { sourceCard: CARD_ID, flow: { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID, optional: true } }
    }
    const origin = context.actionContext?.sourceLocation as { kind?: unknown; spaceId?: unknown } | undefined
    if (origin?.kind !== 'actionSpace' || origin.spaceId !== spaceId) return
    if (!getActionNewlyUsedTiles(context).length) return
    const useId = availablePlowUseId(context)
    if (useId) return { sourceCard: CARD_ID, flow: optionalSecondPlow(CARD_ID, useId) }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    modifySowAmount: ({ target }) => target.kind === 'extra' && !target.isField ? undefined : { delta: -1 },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E017_SkimmerPlow = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Skimmer Plow',
    deck: 'E',
    number: 17,
    category: 'FARMYARD_-_PLOWING',
    desc: ['Each time you use the __Farmland__ or __Cultivation__  action space, you can plow 2 <FIELD> instead of 1. Each time you sow, you must place 1 fewer good on each <FIELD> you sow.'],
    cost: { wood: 1 },
    prerequisite: '2 Occupations',
    occupationPrerequisites: { min: 2 },
  },
  impl: cardImpl,
})

export const E017_SkimmerPlow_impl = E017_SkimmerPlow.impl
