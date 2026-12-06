import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'B120_Sweep'
const ABOVE_TURN_BY_ROUND: Record<number, number> = {
  5: 2,
  6: 3,
  7: 4,
  8: 5,
  9: 6,
  10: 8,
  11: 9,
  14: 11,
}

const ABOVE_FIXED_BY_ROUND: Record<number, string> = {
  12: 'day-laborer',
  13: 'fishing',
}

const getAboveSpaceId = (
  round: number,
  roundActionOrder: (string | null)[],
): string | null => {
  if (ABOVE_FIXED_BY_ROUND[round]) return ABOVE_FIXED_BY_ROUND[round]!
  const turn = ABOVE_TURN_BY_ROUND[round]
  if (!turn) return null
  return roundActionOrder[turn - 1] ?? null
}

const listener: CardListenerRegistration = {
  id: 'B120-sweep-before-place-farmer',
  cardIds: [CARD_ID],
  actionSpaces: 'all',
  phases: ['before'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!context.space) return
    const round = context.state.round
    const aboveId = getAboveSpaceId(round, context.state.roundActionOrder ?? [])
    if (!aboveId) return
    if (context.space.id !== aboveId) return
    return { flow: gainLeaf(CARD_ID, { clay: 2 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B120_Sweep = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Sweep',
    deck: 'B',
    number: 120,
    category: 'BUILDING_RESOURCE_PROVIDER',
    desc: [
        'Each time before you use the action space above the most recent round 1-14 action space, you get 2 <CLAY>.',
      ],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const B120_Sweep_impl = B120_Sweep.impl
