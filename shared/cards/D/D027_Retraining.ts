import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { isCardFlagged } from '../helpers/card-state'
import { isUsedThisTurn, markUsedThisTurnLeaf } from '../helpers/turn-token'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import type { CardImpl } from '../registry'
import { filterAvailableMajorImprovementIds } from '../major/supply'
import { BASKETMAKER_IDS, JOINERY_IDS, POTTERY_IDS, majorCopyLabel, returnableCopies } from '../helpers/major-copies'

const CARD_ID = 'D027_Retraining'

const swapOptions = (state: GameState, player: PlayerState) => {
  const options: { from: string; to: string }[] = []
  for (const [sources, targets] of [[JOINERY_IDS, POTTERY_IDS], [POTTERY_IDS, BASKETMAKER_IDS]] as const) {
    for (const to of filterAvailableMajorImprovementIds(state, targets)) {
      for (const from of returnableCopies(player, sources)) {
        options.push({ from, to })
      }
    }
  }
  return options
}

const RENOVATED_KEY = 'renovatedTurnToken'

const clearLegacyFlagFlow: ActionFlow = {
  type: 'leaf',
  actionId: 'special-effect',
  sourceCard: CARD_ID,
  params: { kind: 'set-flag', flag: false },
}

const renovationListener: CardListenerRegistration = {
  id: 'D27-retraining-after-renovation',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['renovate-house'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (isUsedThisTurn(context.player, CARD_ID, RENOVATED_KEY)) return
    const flow = markUsedThisTurnLeaf(context.player, CARD_ID, RENOVATED_KEY)
    if (!flow) return
    return { flow, sourceCard: CARD_ID }
  },
}

const swapFlow = (state: GameState, player: PlayerState): ActionFlow | undefined => {
  const swaps = swapOptions(state, player)
  if (swaps.length === 0) return
  return {
    type: swaps.length > 1 ? 'xor' : 'seq',
    optional: true,
    children: swaps.map(({ from, to }): ActionFlow => ({
      type: 'leaf',
      actionId: 'special-effect',
      sourceCard: CARD_ID,
      params: { kind: 'swap-improvement-with-board', from, to },
      ...(swaps.length > 1 ? {
        choiceLabelKey: 'ui.interactionUseCard',
        choiceLabelParams: { card: `${majorCopyLabel(from)} → ${majorCopyLabel(to)}` },
      } : {}),
    })),
  }
}

const endTurnFlow = (state: GameState, player: PlayerState): ActionFlow | undefined => {
  const legacyFlag = isCardFlagged(player, CARD_ID)
  if (!legacyFlag && !isUsedThisTurn(player, CARD_ID, RENOVATED_KEY)) return
  const swap = swapFlow(state, player)
  if (!legacyFlag) return swap
  return swap ? { type: 'seq', children: [clearLegacyFlagFlow, swap] } : clearLegacyFlagFlow
}

const cardImpl = {
  listeners: [renovationListener],
  effect: {
    id: CARD_ID,
    onEndTurn: (state, player) => endTurnFlow(state, player),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D027_Retraining = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Retraining',
    deck: 'D',
    number: 27,
    category: 'ACTIONS_BOOSTER',
    desc: [
        "At the end of each turn in which you renovate, you can exchange your __Joinery__ for the __Pottery__ or your __Pottery__ for the __Basketmaker's Workshop__.",
      ],
    vp: 1,
    cost: { food: 1 },
    prerequisite: '1 Occupation',
    occupationPrerequisites: { min: 1 },
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const D027_Retraining_impl = D027_Retraining.impl
