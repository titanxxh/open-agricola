import type { ActionDefinition, CardState, PlayerState } from '../../../contract/types'
import { cardEffectHandChangedEvent } from '../../../session/private-hand-events'
import { completeMinorCardPass } from '../../helpers/minor-card-passing'
import { assertImprovementCanLeave } from '../../../domain/pledged-improvement'
import { ensureCardModifiers } from '../../../cards/card-modifiers'
import { ENTERED_PLAY_ROUND_KEY, writeCardExtraData } from '../../../cards/helpers/card-state'

const ACTION_ID = 'pass-minor-card-to-left'

const readCardId = (params?: Record<string, unknown>) =>
  typeof params?.cardId === 'string' && params.cardId.length > 0 ? params.cardId : null

const removeCard = (cards: string[], cardId: string) => {
  const index = cards.indexOf(cardId)
  if (index < 0) return false
  cards.splice(index, 1)
  return true
}

const pointsOf = (player: PlayerState, cardId: string): CardState | undefined => {
  const bonusVp = player.cardStates?.[cardId]?.counters?.bonusVp ?? 0
  return bonusVp > 0 ? { counters: { bonusVp } } : undefined
}

const leaveKeepingPoints = (player: PlayerState, cardId: string) => {
  const points = pointsOf(player, cardId)
  delete player.cardStates?.[cardId]
  if (points) player.cardStates = { ...player.cardStates, [cardId]: points }
}

const enterPlay = (player: PlayerState, cardId: string, round: number) => {
  player.minorPlayed.push(cardId)
  ensureCardModifiers(player, cardId)
  writeCardExtraData(player, cardId, ENTERED_PLAY_ROUND_KEY, round)
}

export const passMinorCardToLeftAction: ActionDefinition = {
  id: ACTION_ID,
  nameKey: 'actions.pass-minor-card-to-left.name',
  descriptionKey: 'actions.pass-minor-card-to-left.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ state, player, params, sourceCard, emitPrivateEvent, eventSink }) => {
    const cardId = readCardId(params)
    if (!cardId) return { type: 'fail', errorKey: 'log.cardEffectFail' }
    assertImprovementCanLeave(player, cardId)
    const removed = removeCard(player.minorPlayed, cardId) || removeCard(player.improvements, cardId)
    if (!removed) return { type: 'fail', errorKey: 'log.cardEffectFail' }
    player.activeModifiers = player.activeModifiers?.filter(modifier => modifier.cardId !== cardId)
    const intoPlay = params?.intoPlay === true
    if (intoPlay) leaveKeepingPoints(player, cardId)
    else delete player.cardStates?.[cardId]
    const target = completeMinorCardPass({
      state, player, cardId, sourceActionId: ACTION_ID,
      sourceCardId: sourceCard ?? cardId, eventSink,
      ...(intoPlay ? { receive: (recipient: PlayerState) => enterPlay(recipient, cardId, state.round) } : {}),
    })
    if (target && !intoPlay) emitPrivateEvent?.(cardEffectHandChangedEvent(
      target.id,
      [cardId],
      'minor',
      sourceCard ?? cardId,
      ACTION_ID,
    ))
    return { type: 'ok' }
  },
}
