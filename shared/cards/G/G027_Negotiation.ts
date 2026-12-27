import { defineMinorCard } from '../card-source'
import type { ActionFlow, GameState, PaymentResourceMap, PlayerState } from '../../contract/types'
import { improvementAction, readAllowedPurchases, readImprovementTypes } from '../../actions/effects/improvement'
import type { CardListenerContext } from '../card-listeners'
import { cardCountsAs } from '../helpers/card-type'
import { isCardFlagged } from '../helpers/card-state'
import { returnCopyChoices } from '../helpers/major-copies'
import { isImprovementPledged } from '../../domain/pledged-improvement'
import { returnCardToBoard } from '../helpers/return-card'
import { filterAvailableMajorImprovementIds, getAvailableMajorImprovementIds } from '../major/supply'
import type { CardImpl } from '../registry'

const CARD_ID = 'G027_Negotiation'

const afterReturn = (state: Readonly<GameState>, player: Readonly<PlayerState>, cardId: string) => {
  const nextPlayer: PlayerState = {
    ...player, improvements: [...player.improvements], minorPlayed: [...player.minorPlayed],
    cardStates: { ...player.cardStates }, improvementTypeOverrides: { ...player.improvementTypeOverrides },
  }
  const nextState: GameState = {
    ...state, availableMajorImprovements: [...state.availableMajorImprovements],
    players: state.players.map(entry => entry.id === player.id ? nextPlayer : entry),
  }
  returnCardToBoard(nextPlayer, cardId, nextState)
  return { state: nextState, player: nextPlayer }
}

const negotiate = (context: CardListenerContext): ActionFlow | undefined => {
  const { state, player, sourceCard, space, actionContext } = context
  if (actionContext?.checkedReplaceAction || isCardFlagged(player, CARD_ID)) return
  const allowed = readAllowedPurchases(context.params)
  const offered = getAvailableMajorImprovementIds(state).filter(id => !allowed || allowed.includes(id))
  const minimum = actionContext?.minimumResourcesPaid as PaymentResourceMap | undefined
  const purchases = new Map([...player.improvements, ...player.minorPlayed]
    .filter(id => cardCountsAs(id, 'major', player) && !isImprovementPledged(player, id))
    .flatMap(id => {
      const next = afterReturn(state, player, id)
      const params = {
        types: [...readImprovementTypes(context)], exactCost: {}, allowedPurchases: filterAvailableMajorImprovementIds(next.state, offered),
      }
      return improvementAction.canBeExecutedByPlayer(next.state, next.player, { ...context, ...next, params }) ? [[id, params] as const] : []
    }))
  if (purchases.size === 0) return
  const branches = returnCopyChoices(CARD_ID, [...purchases.keys()]).map((leaf, index): ActionFlow => ({
    type: 'seq', sourceCard: CARD_ID, choiceLabelKey: leaf.choiceLabelKey, choiceLabelParams: leaf.choiceLabelParams, children: [
      leaf,
      {
        type: 'leaf', actionId: 'improvement', params: [...purchases.values()][index], sourceCard,
        actionContext: {
          checkedReplaceAction: true, trueAction: context.trueAction,
          ...(minimum ? { minimumResourcesPaid: { ...minimum } } : {}),
          purchaseActionCardId: actionContext?.purchaseActionCardId ?? sourceCard ?? space?.id,
        },
      },
    ],
  }))
  return {
    type: 'seq', choiceLabelKey: 'ui.interactionUseCard', choiceLabelParams: { card: `{card:${CARD_ID}}` }, children: [
      { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
      branches.length === 1 ? branches[0]! : { type: 'xor', sourceCard: CARD_ID, children: branches },
    ],
  }
}

const cardImpl = {
  listeners: [
    {
      id: CARD_ID, cardIds: [CARD_ID], actions: ['improvement'], phases: ['computeReplace'],
      handler: context => {
        const alternativeFlow = negotiate(context)
        if (alternativeFlow) return { decline: true, alternativeFlow, sourceCard: CARD_ID }
      },
    },
    {
      id: `${CARD_ID}-doable`, cardIds: [CARD_ID], actions: ['improvement'], phases: ['isDoable'],
      handler: context => !context.doable && !context.choice && negotiate(context) ? { doable: true } : undefined,
    },
  ],
} satisfies CardImpl

export const G027_Negotiation = defineMinorCard({
  meta: {
    id: "G027_Negotiation",
    name: "Negotiation",
    deck: "G",
    number: 27,
    category: "ACTIONS_BOOSTER",
    desc: ["Once this game, when you build a Major Improvement, you can return any Major Improvement that you have instead of paying the cost of the new Improvement."],
    cost: { stone: 1 },
    implemented: true,
  },
  impl: cardImpl,
})
