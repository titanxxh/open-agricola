import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { Bonus } from '../../contract/types'
import { writeCardInfobox } from '../helpers/card-state'
import type { CardImpl } from '../registry'

const CARD_ID = 'E123_ResourceHoarder'

const INITIAL_STACK = ['stone', 'clay', 'stone', 'reed', 'wood', 'clay'] as const

const getStack = (player: { cardStates?: Record<string, { stack?: string[] }> }): string[] =>
  player.cardStates?.[CARD_ID]?.stack ?? []

const updateInfobox = (player: Parameters<typeof writeCardInfobox>[0]) => {
  const stack = getStack(player)
  if (stack.length === 0) return
  writeCardInfobox(player, CARD_ID, `Stack: ${stack.join(', ')} (top→)`)
}

const computeCostsListener: CardListenerRegistration = {
  id: 'E123-resource-hoarder-compute-costs',
  cardIds: [CARD_ID],
  phases: ['computeCosts' as ActionHookPhase],
  actions: ['construct', 'improvement', 'renovate-house'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const stack = getStack(context.player)
    const N = stack.length
    if (N === 0) return

    const choices = []
    for (let k = 0; k <= N; k++) {
      const discount: Partial<Record<string, number>> = {}
      for (let i = 0; i < k; i++) {
        const res = stack[stack.length - 1 - i]!
        discount[res] = (discount[res] ?? 0) + 1
      }
      choices.push({ discount: discount as import('../../contract/types').BonusChoice['discount'] })
    }
    const bonus: Bonus = {
      choices,
      optional: true,
      choiceAffectsState: true,
      sources: [CARD_ID],
    }
    return { bonuses: [bonus] }
  },
}

const afterPayListener: CardListenerRegistration = {
  id: 'E123-resource-hoarder-after-pay',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['pay'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const stack = getStack(context.player)
    if (stack.length === 0) return
    const payment = context.eventQuery.find('resource.paid', (event) =>
      event.bonusSources?.includes(CARD_ID) === true,
    )
    if (!payment) return
    const k = payment.bonusChoiceIndex?.[CARD_ID] ?? 1
    if (k <= 0) return

    const popCount = Math.min(k, stack.length)
    const remaining = stack.slice(0, stack.length - popCount)
    return {
      flow: {
        type: 'seq',
        children: [
          ...Array.from({ length: popCount }, () => ({
            type: 'leaf' as const,
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: { kind: 'pop-card-stack-top' },
          })),
          ...(remaining.length > 0
            ? [{
                type: 'leaf' as const,
                actionId: 'special-effect',
                sourceCard: CARD_ID,
                params: { kind: 'set-infobox', text: `Stack: ${remaining.join(', ')} (top→)` },
              }]
            : []),
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [computeCostsListener, afterPayListener],
  effect: {
  id: CARD_ID,
  onBuy: (_state, player) => {
    if (!player.cardStates) player.cardStates = {}
    if (!player.cardStates[CARD_ID]) player.cardStates[CARD_ID] = {}
    player.cardStates[CARD_ID]!.stack = [...INITIAL_STACK]
    updateInfobox(player)
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E123_ResourceHoarder = defineOccupationCard({
  presentation: { stack: true },
  meta: {
    id: CARD_ID,
    name: 'Resource Hoarder',
    deck: 'E',
    number: 123,
    desc: ['Pile resources as depicted on this card. You can use the top item(s) when building a room, playing/building an improvement, or renovating. (From bottom to top: <STONE>, <CLAY>, <STONE>, <REED>, <WOOD>, <CLAY>)'],
    cost: {},
    players: '1+',
    category: 'BUILDING_RESOURCES_-_CLAY_AND/OR_STONE',
  },
  impl: cardImpl,
})

export const E123_ResourceHoarder_impl = E123_ResourceHoarder.impl
