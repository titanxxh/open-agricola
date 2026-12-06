import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase } from '../../actions/hooks'
import { buildRenovationPlan, canRenovate } from '../../actions/effects/renovation'
import type { CardImpl } from '../registry'

const CARD_ID = 'A087_Conservator'

const choiceCandidateListener: CardListenerRegistration = {
  id: 'A87-conservator-add-stone-renovation-target',
  cardIds: [CARD_ID],
  phases: ['computeChoiceCandidates' as ActionHookPhase],
  actions: ['renovate-house'],
  handler: (context) => {
    if (!context.player.occupationPlayed.includes(CARD_ID)) return
    if (context.player.houseType !== 'wood') return
    return {
      extraOptions: [
        { value: 'stone', labelKey: 'ui.interactionConservatorDirectStone', sourceCard: CARD_ID },
      ],
      sourceCard: CARD_ID,
    }
  },
}

const isDoableListener: CardListenerRegistration = {
  id: 'A87-conservator-isDoable-renovate-house',
  cardIds: [CARD_ID],
  phases: ['isDoable' as ActionHookPhase],
  actions: ['renovate-house'],
  handler: (context) => {
    if (!context.player.occupationPlayed.includes(CARD_ID)) return
    if (context.player.houseType !== 'wood') return
    if (context.doable) return
    const stonePlan = buildRenovationPlan(context.player, 'stone')
    if (!canRenovate(context.player, undefined, stonePlan)) return
    return { doable: true }
  },
}

const cardImpl = {
  listeners: [choiceCandidateListener, isDoableListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A087_Conservator = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Conservator',
    deck: 'A',
    number: 87,
    category: 'FARM_PLANNER',
    desc: [
        'When you renovate your home, you can renovate from <WOOD> directly into <STONE>.',
      ],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const A087_Conservator_impl = A087_Conservator.impl
