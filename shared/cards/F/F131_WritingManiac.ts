import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionExecutionContext, ActionFlow, GameState, PlayerState } from '../../contract/types'
import { cardIdentityChoice } from '../../actions/helpers/card-choice'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { cardEffectHandChangedEvent } from '../../session/private-hand-events'
import { incCounter, readPrivateCardData, writePrivateCardData } from '../helpers/card-state'

const CARD_ID = 'F131_WritingManiac'
const PLACE = 'card_F131_WritingManiac_place'
const TAKE = 'card_F131_WritingManiac_take'
const ROUNDS = [5, 7, 9, 11]

const readPlaced = (player: PlayerState) => readPrivateCardData<Record<string, string>>(player, CARD_ID, 'placed') ?? {}
const writePlaced = (player: PlayerState, placed: Record<string, string>) => writePrivateCardData(player, CARD_ID, 'placed', placed)

const placeFlow = (state: GameState, player: PlayerState): ActionFlow | undefined => {
  const placed = readPlaced(player)
  const round = ROUNDS.find(value => value > state.round && !placed[value])
  return round && player.occupationHand.length
    ? { type: 'leaf', actionId: PLACE, sourceCard: CARD_ID, params: { round } } : undefined
}

const place = ({ state, player, params, emitPrivateEvent }: ActionExecutionContext, cardId: string) => {
  const placed = readPlaced(player)
  const round = Number(params?.round)
  if (!player.occupationHand.includes(cardId) || !ROUNDS.includes(round) || placed[round]) {
    return { type: 'fail' as const, errorKey: 'log.actionFail' as const }
  }
  writePlaced(player, { ...placed, [round]: cardId })
  player.occupationHand = player.occupationHand.filter(id => id !== cardId)
  incCounter(player, CARD_ID, 'cards', 1)
  emitPrivateEvent?.(cardEffectHandChangedEvent(player.id, [cardId], 'occupation', CARD_ID))
  const flow = placeFlow(state, player)
  return flow ? { type: 'flow' as const, flow } : { type: 'ok' as const }
}

registerAdHocAction({
  id: PLACE,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_, player) => player.occupationHand.length > 0,
  execute: context => {
    const hand = context.player.occupationHand
    if (hand.length === 1) return place(context, hand[0]!)
    return {
      type: 'request',
      promptKey: 'ui.interactionFlowSelect',
      request: { kind: 'choice', options: hand.map(id => cardIdentityChoice(id, 'occupation', id)) },
    }
  },
  resolveChoice: place,
})

registerAdHocAction({
  id: TAKE,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player) => readPlaced(player)[state.round] !== undefined,
  execute: ({ state, player, emitPrivateEvent }) => {
    const { [state.round]: cardId, ...rest } = readPlaced(player)
    if (!cardId) return { type: 'fail', errorKey: 'log.actionFail' }
    writePlaced(player, rest)
    player.occupationHand = [...player.occupationHand, cardId]
    incCounter(player, CARD_ID, 'cards', -1)
    emitPrivateEvent?.(cardEffectHandChangedEvent(player.id, [cardId], 'occupation', CARD_ID))
    return { type: 'flow', flow: {
      type: 'leaf', actionId: 'occupation', optional: true, sourceCard: CARD_ID,
      params: { exactCost: { food: 2 }, allowedCards: [cardId] },
    } }
  },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: placeFlow,
    onRoundStart: (state, player) => readPlaced(player)[state.round]
      ? { type: 'leaf', actionId: TAKE, sourceCard: CARD_ID } : undefined,
  },
} satisfies CardImpl

export const F131_WritingManiac = defineOccupationCard({
  meta: {
    id: "F131_WritingManiac",
    name: "Writing Maniac",
    deck: "F",
    number: 131,
    category: "ACTIONS_BOOSTER",
    desc: ["Place 1 Occupation from hand, face down, on each space for Rounds 5, 7, 9, and 11. At the start of these Rounds, play it for 2 <FOOD> or return it to your hand."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  presentation: { counters: ['cards'] },
  impl: cardImpl,
})
