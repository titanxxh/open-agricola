import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { buildSowFarmInteraction } from '../../domain/farmyard-interaction'
import { isUnconditionalSow } from '../../actions/effects/sow'
import { readCardExtraData } from './card-state'

const CLOSED = 'sowClosed'
const sources = new Set<string>()

export const isSowExtraClosed = (player: PlayerState, cardId: string) => readCardExtraData(player, cardId, CLOSED) === true

export const unconditionalSowExtra = (cardId: string): CardListenerRegistration[] => {
  sources.add(cardId)
  const mark = (value: boolean): ActionFlow => ({
    type: 'leaf', actionId: 'special-effect', sourceCard: cardId, params: { kind: 'set-extra-data', key: CLOSED, value },
  })
  const conditional = (ctx: CardListenerContext) =>
    ctx.actionContext?.trueAction === false || !isUnconditionalSow(ctx.actionContext, ctx.player)
  return [
    {
      id: `${cardId}-admit`, cardIds: [cardId], actions: ['sow'], phases: ['isDoable'],
      handler: ctx => {
        if (!ctx.doable || isSowExtraClosed(ctx.player, cardId) || !conditional(ctx)) return
        const closed = { ...ctx.player, cardStates: { ...ctx.player.cardStates, ...Object.fromEntries([...sources].map(source => [source, {
          ...ctx.player.cardStates[source], extraData: { ...ctx.player.cardStates[source]?.extraData, [CLOSED]: true },
        }])) } }
        const farm = buildSowFarmInteraction(closed, ctx.actionContext)
        if (farm.farmType === 'sow' && !farm.selectableFields.length) return { doable: false }
      },
    },
    {
      id: `${cardId}-close`, cardIds: [cardId], actions: ['sow'], phases: ['before'], mandatory: true, beforeAdmission: 'triggerOnly',
      handler: ctx => conditional(ctx) ? { sourceCard: cardId, flow: mark(true) } : undefined,
    },
    {
      id: `${cardId}-open`, cardIds: [cardId], actions: ['sow'], phases: ['immediatelyAfter'], mandatory: true,
      handler: ctx => isSowExtraClosed(ctx.player, cardId) ? { sourceCard: cardId, flow: mark(false) } : undefined,
    },
  ]
}
