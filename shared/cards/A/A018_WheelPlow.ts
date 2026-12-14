import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { isCardFlagged } from '../helpers/card-state'
import { getRoundPersonPlacementOrder, getSpaceUsePersonPlacementOrdinal } from '../helpers/round-placement'
import { readActionSnapshotExtraData } from '../helpers/action-snapshot'
import { pairedPlows, spendPlowUse } from '../helpers/paired-plow'
import type { CardImpl } from '../registry'

const CARD_ID = 'A018_WheelPlow'
const TRIGGER_SPACES = new Set(['farmland', 'cultivation'])

const listener: CardListenerRegistration = {
  id: 'A18-wheel-plow-before-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  mandatory: true,
  actionSpaces: ['farmland', 'cultivation'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (isCardFlagged(context.player, CARD_ID)) return
    if (context.sourceCard === CARD_ID) return
    if (!context.space || !TRIGGER_SPACES.has(context.space.id)) return
    if (getRoundPersonPlacementOrder(context.player).length !== 1) return
    const actionContext = context.actionContext ?? (context.actionSpaceUse?.newPlacement
      ? { placedWorkerId: readActionSnapshotExtraData<string>(context.player, 'placedWorkerId') }
      : undefined)
    if (getSpaceUsePersonPlacementOrdinal(context.player, actionContext) !== 1) return
    return { flow: pairedPlows(CARD_ID, 2, context.actionSpaceUse?.useId), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener, spendPlowUse(CARD_ID, 'once')],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A018_WheelPlow = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Wheel Plow',
    deck: 'A',
    number: 18,
    category: 'FARM_PLANNER',
    desc: ['Once this game, when you use the __Farmland__ or __Cultivation__ action space with the first person you place in a round, you can plow 2 additional <FIELD>.'],
    cost: { wood: 2 },
    prerequisite: '2 Occupations',
    occupationPrerequisites: { min: 2 },
  },
  impl: cardImpl,
})

export const A018_WheelPlow_impl = A018_WheelPlow.impl
