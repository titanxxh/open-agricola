import { defineMinorCard } from '../card-source'
import { PaymentSolver } from '../../actions/payment'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import type { GameState, PlayerState } from '../../contract/types'
import { getIrrigationMinorDeck, takeTopIrrigationMinor } from '../../irrigation/minor-deck'
import { getMinorImprovementCard } from '../catalog'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { payThenActionFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W100_GamblingDen'
const REVEAL = 'card_W100_GamblingDen_reveal'
const KEPT_COSTS = ['fruit', 'cider', 'food'] as const

const cardsUnderneath = (player: Readonly<PlayerState>): string[] =>
  readCardExtraData<string[]>(player, CARD_ID, 'cardsUnderneath') ?? []

const canReveal = (state: GameState) => getIrrigationMinorDeck(state).length > 0

const isKept = (cardId: string) => {
  const { cost = {}, altCosts = [] } = getMinorImprovementCard(cardId) ?? {}
  const printed = PaymentSolver.isComplexCost(cost) ? [cost.fee, ...cost.fees ?? []] : [cost]
  return [...printed, ...altCosts].some(price => KEPT_COSTS.some(good => (price?.[good] ?? 0) > 0))
}

registerAdHocAction({
  id: REVEAL,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  producesProtectedObservation: true,
  canBeExecutedByPlayer: canReveal,
  execute: ({ state, player, eventSink, reportProtectedObservation }) => {
    const cardId = takeTopIrrigationMinor(state)
    if (!cardId) return { type: 'ok' }
    reportProtectedObservation?.({ kind: 'hidden-information', recipientPlayerIds: state.players.map(({ id }) => id) })
    const kept = isKept(cardId)
    if (kept) writeCardExtraData(player, CARD_ID, 'cardsUnderneath', [...cardsUnderneath(player), cardId])
    eventSink?.emit<'card.revealed'>({ type: 'card.revealed', sourceCardId: CARD_ID, playerId: player.id, cardId, kept })
    return { type: 'ok' }
  },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    stageEligibility: { onWorkStart: canReveal },
    onWorkStart: state => canReveal(state)
      ? payThenActionFlow({ cardId: CARD_ID, cost: { food: 1 }, action: { type: 'leaf', actionId: REVEAL, sourceCard: CARD_ID } }).flow
      : undefined,
    computeBonusScore: (_state, player) => cardsUnderneath(player).length,
    getStatePresentation: player => ({ infobox: `+${cardsUnderneath(player).length}` }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W100_GamblingDen = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Gambling Den",
    deck: "W",
    number: 100,
    category: "POINTS_PROVIDER",
    desc: ["At the start of each Work Phase, you can pay 1 <FOOD> to reveal and discard the top card of the W deck. If it has <FRUIT>, <CIDER>, or <FOOD> in its cost, place it under this card. During scoring, you get 1 <SCORE> for each card underneath this one."],
    cost: { wood: 1, stone: 1 },
    vp: 1,
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W100_GamblingDen_impl = W100_GamblingDen.impl
