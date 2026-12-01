import { registerAdHocAction } from '../../../actions/helpers/ad-hoc-action-registry'
import { cardIdentityChoice } from '../../../actions/helpers/card-choice'
import type { GameState, PlayerState } from '../../../contract/types'
import { cardEffectHandChangedEvent } from '../../../session/private-hand-events'
import { defineOccupationCard } from '../../card-source'
import { playerHasCardCapability } from '../../helpers/card-type'
import { gainLeaf, payGainFlow } from '../../helpers/pay-gain-node'

const CARD_ID = 'CFL034_FranciscanMonk'
const DISCARD = 'card_CFL034_FranciscanMonk_discard-minor'
const PROTECT_DRAW = 'card_CFL034_FranciscanMonk_protect-draw'
const draw = { cardType: 'occupation', count: 1 }

const canExchange = (state: GameState, player: PlayerState) =>
  player.minorHand.length > 0 && state.ordinaryCardDecks.occupation.length > 0
  && !playerHasCardCapability(player, 'preventsHandDiscard')

registerAdHocAction({
  id: DISCARD,
  nameKey: 'actions.discard-from-hand.name',
  descriptionKey: 'actions.discard-from-hand.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: canExchange,
  choicePromptKey: 'ui.interactionDiscardFromHand',
  getBaseChoiceOptions: ({ player }) => player.minorHand.map(id => cardIdentityChoice(id, 'minor')),
  execute: () => ({ type: 'fail', errorKey: 'log.actionFail' }),
  resolveChoice: ({ state, player, emitPrivateEvent }, choice) => {
    const index = player.minorHand.indexOf(choice)
    if (index < 0 || !canExchange(state, player)) {
      return { type: 'fail', errorKey: 'log.actionFail', recoverable: true }
    }
    player.minorHand.splice(index, 1)
    emitPrivateEvent?.(cardEffectHandChangedEvent(player.id, [choice], 'minor', CARD_ID, DISCARD))
    return { type: 'ok' }
  },
})

registerAdHocAction({
  id: PROTECT_DRAW,
  nameKey: 'actions.draw-ordinary-cards.name',
  descriptionKey: 'actions.draw-ordinary-cards.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ state }) => {
    state.pendingUndoBoundary = true
    return { type: 'ok' }
  },
})

export const CFL034_FranciscanMonk = defineOccupationCard({
  meta: {
    id: CARD_ID, name: 'Franciscan Monk', deck: 'CFL', number: 34,
    players: '1+', artUrl: 'assets/classic/CFL/CFL034.png',
    desc: ['When you play this card, you receive 1 <GRAIN>. You may immediately discard a begging card. At any time, you may exchange 1 minor improvement from your hand for 1 new occupation taken randomly from the deck.'],
  },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: (_state, player) => {
        const grain = gainLeaf(CARD_ID, { grain: 1 })
        if (!player.resources.begging) return grain
        return { type: 'seq', children: [grain, payGainFlow({ cardId: CARD_ID, cost: { begging: 1 } })] }
      },
    },
    listeners: [{
      id: CARD_ID + '-exchange', cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
      preScoring: true,
      handler: ({ state, player }) => {
        if (!canExchange(state, player)) return
        return {
          labelKey: 'cards.CFL034_FranciscanMonk.exchange',
          flow: { type: 'seq', children: [
            { type: 'leaf', actionId: DISCARD, sourceCard: CARD_ID },
            // A mandatory leaf after the disclosure would close the pre-scoring window.
            { type: 'leaf', actionId: PROTECT_DRAW, sourceCard: CARD_ID },
            { type: 'leaf', actionId: 'draw-ordinary-cards', actionContext: draw, sourceCard: CARD_ID },
          ] },
        }
      },
    }],
  },
})
