import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { optionalSecondPlow } from '../helpers/paired-plow'
import { readCardExtraData } from '../helpers/card-state'
import { getActionNewlyUsedTiles } from '../helpers/farmyard-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'E017_SkimmerPlow'

const useKey = (spaceId: string) => `plowUse:${spaceId}`

const rememberUse: CardListenerRegistration = {
  id: 'E17-skimmer-plow-remember-use',
  cardIds: [CARD_ID],
  actionSpaces: ['farmland', 'cultivation'],
  phases: ['before'],
  beforeAdmission: 'triggerOnly',
  mandatory: true,
  handler: ({ actionSpaceUse, space }) => {
    const useId = actionSpaceUse?.useId
    if (!useId) return
    return {
      countCardUse: false,
      flow: {
        type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
        params: { kind: 'set-extra-data', key: useKey(space.id), value: useId },
      },
    }
  },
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
    const useId = readCardExtraData<string>(context.player, CARD_ID, useKey(spaceId))
    if (useId) return { sourceCard: CARD_ID, flow: optionalSecondPlow(CARD_ID, useId) }
  },
}

const cardImpl = {
  listeners: [rememberUse, listener],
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
