import { defineOccupationCard } from '../card-source'
import type { ActionFlow, ActionSpace, Resource } from '../../contract/types'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import { USED_THIS_TURN_KEY, isUsedThisTurn, readTurnScopeToken } from '../helpers/turn-token'
import type { CardImpl } from '../registry'

const CARD_ID = 'B161_Weakling'
const isAccumulationSpace = (space: ActionSpace): boolean => {
  const gpr = space.gainPerRound ?? {}
  return Object.values(gpr).some((v) => (v ?? 0) > 0)
}

const totalResources = (res?: Partial<Resource>): number => {
  if (!res) return 0
  return Object.values(res).reduce<number>((sum, v) => sum + (v ?? 0), 0)
}

const listener: CardListenerRegistration = {
  id: 'B161-weakling-before-place-farmer',
  cardIds: [CARD_ID],
  phases: ['before'],
  actions: ['place-farmer'],
  mandatory: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.state.roundPhase !== 'work' || isUsedThisTurn(context.player, CARD_ID)) return
    if (
      context.actionContext?.viaCardJump === true &&
      typeof context.actionContext.workerId !== 'string'
    ) return
    const usedSpaceId = context.space?.id
    const fullSpaces = (context.state.actionSpaces ?? [])
      .filter(space => isAccumulationSpace(space) && totalResources(space.resources) >= 5)
    const rewarded = fullSpaces.length > 0 && !fullSpaces.some(space => space.id === usedSpaceId)
    const token = readTurnScopeToken(context.player)
    const mark: ActionFlow | undefined = token === undefined ? undefined : {
      type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
      params: { kind: 'set-extra-data', key: USED_THIS_TURN_KEY, value: token, silent: true },
    }
    if (!rewarded) return mark ? { flow: mark, sourceCard: CARD_ID, countCardUse: false } : undefined
    const gain = gainLeaf(CARD_ID, { vegetable: 1 })
    return { flow: mark ? { type: 'seq', children: [mark, gain] } : gain, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B161_Weakling = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Weakling',
    deck: 'B',
    number: 161,
    category: 'CROP_PROVIDER',
    desc: [
        'Each time it is your turn in the work phase, if there are one or more accumulation spaces with 5+ goods on them and you do not use any of them, you get 1 <VEGETABLE>.',
      ],
    cost: {},
    players: '4+',
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const B161_Weakling_impl = B161_Weakling.impl
