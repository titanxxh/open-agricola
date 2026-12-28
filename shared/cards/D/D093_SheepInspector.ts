import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { ActionFlow } from '../../contract/types'
import { isCardFlagged } from '../helpers/card-state'
import { spaceHasPlayer } from '../../domain/space'
import { canStartAfterFee } from '../helpers/granted-action'
import type { CardImpl } from '../registry'

const CARD_ID = 'D093_SheepInspector'
const FEE = { sheep: 1, food: 2 }
const MEETING_PLACE_PREFIX = 'meeting-place'

const isMeetingPlace = (spaceId: string) => spaceId.startsWith(MEETING_PLACE_PREFIX)

const countCandidateSpaces = (
  context: CardListenerContext,
  excludeSpaceId: string | undefined,
): number => {
  return context.state.actionSpaces.filter((space) => {
    if (!spaceHasPlayer(space, context.player.id)) return false
    if (excludeSpaceId && space.id === excludeSpaceId) return false
    if (isMeetingPlace(space.id)) return false
    return true
  }).length
}

const listener: CardListenerRegistration = {
  id: 'D93-sheep-inspector-after-place-farmer',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['place-farmer'],
  scope: 'player',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (isCardFlagged(context.player, CARD_ID)) return

    const justPlacedSpaceId = context.space?.id
    const candidates = countCandidateSpaces(context, justPlacedSpaceId)
    if (candidates === 0) return
    const recallParams = { excludeSpaceId: justPlacedSpaceId, excludeMeetingPlace: true }
    if (!canStartAfterFee({ cardId: CARD_ID, fee: FEE, actionId: 'recall-placed-worker', params: recallParams }, context.state, context.player, context.actionHooks)) return

    const flow: ActionFlow = {
      type: 'seq',
      optional: true,
      children: [
        {
          type: 'leaf',
          actionId: 'special-effect',
          sourceCard: CARD_ID,
          params: { kind: 'set-flag', flag: true },
        },
        {
          type: 'leaf',
          actionId: 'pay',
          sourceCard: CARD_ID,
          params: { ...FEE },
        },
        {
          type: 'leaf',
          actionId: 'recall-placed-worker',
          sourceCard: CARD_ID,
          params: { ...recallParams },
        },
      ],
    }
    return {
      flow,
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
  id: CARD_ID,
  onWorkStart: (_state, player) => {
    if (isCardFlagged(player, CARD_ID)) {
      return { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: false } }
    }
    return
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D093_SheepInspector = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Sheep Inspector",
    deck: "D",
    number: 93,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per work phase, after you complete a person action, you can pay 1 <SHEEP> and 2 <FOOD> to return another person you placed home, unless it is on the __Meeting Place__ action space."],
    cost: {},
    players: "1+",
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const D093_SheepInspector_impl = D093_SheepInspector.impl
