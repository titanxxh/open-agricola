import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { CardImpl } from '../registry'
import { sourcedMandatoryBonus } from '../helpers/renovation-cost'

const CARD_ID = 'D013_Trowel'

const anytimeListener: CardListenerRegistration = {
  id: 'D13-trowel-anytime',
  cardIds: [CARD_ID],
  actions: ['anytime'],
  phases: ['anytime' as ActionHookPhase],
  preScoring: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.player.houseType === 'stone') return
    return {
      flow: {
        type: 'leaf',
        actionId: 'renovate-house',
        sourceCard: CARD_ID,
        params: { selectedOption: 'stone' },
      },
      sourceCard: CARD_ID,
    }
  },
}

const choiceCandidateListener: CardListenerRegistration = {
  id: 'D13-trowel-add-stone-renovation-target',
  cardIds: [CARD_ID],
  phases: ['computeChoiceCandidates' as ActionHookPhase],
  actions: ['renovate-house'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.sourceCard !== CARD_ID) return
    if (context.player.houseType !== 'wood') return
    return {
      extraOptions: [
        { value: 'stone', labelKey: 'cards.D013_Trowel.optionStone', sourceCard: CARD_ID },
      ],
      sourceCard: CARD_ID,
    }
  },
}

const computeCostsListener: CardListenerRegistration = {
  id: 'D13-trowel-compute-costs-renovation',
  cardIds: [CARD_ID],
  phases: ['computeCosts' as ActionHookPhase],
  actions: ['renovate-house'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.sourceCard !== CARD_ID) return
    const selected = (context.params as { selectedOption?: unknown } | undefined)?.selectedOption
    const houseType = context.player.houseType
    const rooms = context.player.rooms
    if (selected === 'clay') {
      const costs = { clay: 999, reed: 999 }
      return {
        costs,
        costAttribution: [{ sourceCard: CARD_ID, costs }],
        sourceCard: CARD_ID,
      }
    }
    if (selected === 'stone' && houseType === 'wood') {
      return {
        bonuses: [sourcedMandatoryBonus(CARD_ID, { food: -rooms, reed: -(rooms - 1) })],
        sourceCard: CARD_ID,
      }
    }
    if (selected === 'stone' && houseType === 'clay') {
      return {
        bonuses: [sourcedMandatoryBonus(CARD_ID, { reed: 1 })],
        sourceCard: CARD_ID,
      }
    }
  },
}

const cardImpl = {
  listeners: [anytimeListener, choiceCandidateListener, computeCostsListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D013_Trowel = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Trowel',
    deck: 'D',
    number: 13,
    category: 'FARM_PLANNER',
    desc: [
        'At any time, you can renovate your house to <STONE>. From a wooden house, this costs 1 <STONE>, 1 <REED>, and 1 <FOOD> per room. From a clay house, this costs 1 <STONE> per room.',
      ],
    cost: { wood: 1 },
  },
  impl: cardImpl,
})

export const D013_Trowel_impl = D013_Trowel.impl
