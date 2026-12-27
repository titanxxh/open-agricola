import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import type { PlayerState } from '../../contract/types'
import { isWorkPhaseOpen } from '../../domain/action-space-use'
import { gainLeaf } from '../helpers/pay-gain-node'
import { readRoundRecord, spaceUseRecordListener } from '../helpers/round-record'
import type { CardImpl } from '../registry'

const CARD_ID = 'D176_Woodshacker'
const CLAY_BY_USE = [1, 2]
const rewardKey = (player: PlayerState, clay: number) => `${player.id}:${clay}`

const woodUseListener = spaceUseRecordListener<Record<string, string>>({
  cardId: CARD_ID,
  record: (uses = {}, { state, actor, space, useId }) => {
    if (!space.gainPerRound.wood || !isWorkPhaseOpen(state)) return
    const clay = CLAY_BY_USE.find(amount => !uses[rewardKey(actor, amount)])
    return clay ? { ...uses, [rewardKey(actor, clay)]: useId } : undefined
  },
})

const listener: CardListenerRegistration = {
  id: 'D176-woodshacker-before-wood',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  mandatory: true,
  handler: ({ state, player, actionSpaceUse }: CardListenerContext): ActionHookResult | void => {
    const uses = readRoundRecord<Record<string, string>>(state, CARD_ID)
    const clay = actionSpaceUse?.useId && CLAY_BY_USE.find(amount => uses?.[rewardKey(player, amount)] === actionSpaceUse.useId)
    if (clay) return { flow: gainLeaf(CARD_ID, { clay }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [woodUseListener, listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D176_Woodshacker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Woodshacker',
    deck: 'D',
    number: 176,
    category: 'BUILDING_RESOURCE_PROVIDER',
    desc: ['In the work phase of each round, the first and the second time you use a <WOOD> accumulation space, you also get 1 and 2 <CLAY> respectively.'],
    cost: {},
    players: '5+',
  },
  impl: cardImpl,
})

export const D176_Woodshacker_impl = D176_Woodshacker.impl
