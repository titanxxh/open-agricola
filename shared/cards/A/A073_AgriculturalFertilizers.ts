import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { readCardExtraData } from '../helpers/card-state'
import { completedPlowPair } from '../helpers/paired-plow'
import { readTurnScopeToken } from '../helpers/turn-token'
import { getActionNewlyUsedTiles } from '../helpers/farmyard-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'A073_AgriculturalFertilizers'

const sow = (): ActionFlow => ({ type: 'leaf', actionId: 'sow', optional: true, sourceCard: CARD_ID })

type PlowScope = number | string

const pendingSows = (player: PlayerState, token: PlowScope) => {
  const pending = readCardExtraData<{ token: PlowScope; count: number }>(player, CARD_ID, 'plowSows')
  return pending?.token === token ? pending.count : 0
}

const offerSows = (player: PlayerState, token: PlowScope | undefined): ActionFlow | undefined => {
  if (token === undefined) return
  const count = pendingSows(player, token)
  if (count === 0) return
  return count === 1 ? sow() : { type: 'seq', children: Array.from({ length: count }, sow) }
}

const afterListener: CardListenerRegistration = {
  id: 'A73-agri-fert-after',
  cardIds: [CARD_ID],
  actions: ['construct', 'fence', 'stables', 'plow'],
  phases: ['after'],
  handler: context => {
    if (context.actionId === 'plow') {
      if (!completedPlowPair(context)) return
      const useId = context.actionContext?.plowPairUseId
      const token = readTurnScopeToken(context.player) ?? (typeof useId === 'string' ? useId : undefined)
      if (token === undefined) return { sourceCard: CARD_ID, flow: sow() }
      const count = pendingSows(context.player, token) + 1
      return {
        sourceCard: CARD_ID,
        flow: {
          type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
          params: { kind: 'set-extra-data', key: 'plowSows', value: { token, count } },
        },
      }
    }
    if (getActionNewlyUsedTiles(context, 'host').length < 2) return
    return { sourceCard: CARD_ID, flow: sow() }
  },
}

const afterWorkerlessPlow: CardListenerRegistration = {
  id: 'A73-agri-fert-after-workerless-plow',
  mandatory: true,
  cardIds: [CARD_ID],
  actionSpaces: ['farmland', 'cultivation'],
  phases: ['after'],
  handler: ({ player, actionSpaceUse }) => {
    const flow = offerSows(player, actionSpaceUse?.useId)
    if (flow) return { flow, sourceCard: CARD_ID, countCardUse: false }
  },
}

const cardImpl = {
  listeners: [afterListener, afterWorkerlessPlow],
  effect: {
    id: CARD_ID,
    onEndTurn: (_state, player) => offerSows(player, readTurnScopeToken(player)),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A073_AgriculturalFertilizers = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Agricultural Fertilizers',
    deck: 'A',
    number: 73,
    category: 'CROP_PROVIDER',
    desc: [
      'Each time after you turn at least 2 unused spaces into used spaces in one action, you get an additional __Sow__ action.',
    ],
    rules: [
      'Plowing triggers this card only if you plow at least 2 fields in one action. The extra field from __Skimmer Plow__ counts together with the field from the action space. At the end of your turn, you may __Sow__ even on fields you plowed later that turn.',
    ],
    cost: {},
    prerequisite: '1 Pasture',
  },
  impl: cardImpl,
})

export const A073_AgriculturalFertilizers_impl = A073_AgriculturalFertilizers.impl
