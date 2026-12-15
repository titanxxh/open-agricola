import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { sumActionSpaceMovedToTriggerPlayerFromSpace } from '../helpers/event-provenance'
import { requireActionHookRegistry, type ActionHookResult } from '../../actions/hooks'
import { getRenovation, renovateHouseAction } from '../../actions/effects/renovation'
import { HookDispatcher } from '../../engine/dispatcher'
import type { CardImpl } from '../registry'

const CARD_ID = 'C169_FastMason'
type RenovationMaterial = 'clay' | 'stone'

const collectedMaterial = (context: CardListenerContext): RenovationMaterial | null => {
  for (const material of ['clay', 'stone'] as const) {
    if ((context.space?.gainPerRound?.[material] ?? 0) > 0
      && sumActionSpaceMovedToTriggerPlayerFromSpace(context, material) > 0) return material
  }
  return null
}

const listener: CardListenerRegistration = {
  id: 'C169-fast-mason-after-clay-stone-collect',
  cardIds: [CARD_ID],
  actionSpaces: 'all',
  phases: ['immediatelyAfter'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const material = collectedMaterial(context)
    if (!material) return
    const { actionHooks, state, player, space } = context
    const defaultPlan = getRenovation(player)
    if (!defaultPlan) return

    const hooks = new HookDispatcher(requireActionHookRegistry(actionHooks))
    const renovation = {
      actionId: renovateHouseAction.id,
      sourceCard: CARD_ID,
      actionContext: { exactCost: { [material]: player.rooms } },
    }
    const probe = { actionHooks, state, player, space, ...renovation }
    if (defaultPlan.nextType !== material) {
      const options = hooks.computeChoiceCandidates(probe).flatMap(result => result.extraOptions ?? [])
      if (!options.some(option => option.value === material && !option.disabled)) return
    }

    const params = { selectedOption: material }
    if (!hooks.isOptionAffordable({ ...probe, params }, renovateHouseAction)) return
    return {
      flow: { type: 'leaf', ...renovation, optional: true, params },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C169_FastMason = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Fast Mason',
    deck: 'C',
    number: 169,
    category: 'FARM_PLANNER',
    desc: ['Immediately after each time you use a <CLAY>/<STONE> accumulation space, you can renovate your house to <CLAY>/<STONE> without paying <REED>.'],
    cost: {},
    players: '5+',
  },
  impl: cardImpl,
})

export const C169_FastMason_impl = C169_FastMason.impl
