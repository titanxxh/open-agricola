import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { ActionChoiceOption } from '../../contract/types'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import { isSpaceOccupied, spaceHasPlayer } from '../../domain/space'
import type { CardImpl } from '../registry'

const CARD_ID = 'B129_Seatmate'
const computeArgsListener: CardListenerRegistration = {
  id: 'B129-seatmate-compute-args',
  cardIds: [CARD_ID],
  phases: ['computeArgs' as ActionHookPhase],
  actions: ['place-farmer'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.state.round < 13) return

    const r13Id = context.state.roundActionOrder[12]
    if (!r13Id) return
    const round13Space = context.state.actionSpaces.find((s) => s.id === r13Id)
    if (!round13Space) return

    if (!isSpaceOccupied(round13Space)) return

    if (spaceHasPlayer(round13Space, context.player.id)) return

    const n = context.state.players.length
    if (n === 3) {
      return {
        extraOptions: buildExtraOptions(round13Space),
        sourceCard: CARD_ID,
      }
    }

    if (n === 4) {
      const ownerIdx = context.state.players.findIndex((p) => p.id === context.player.id)
      if (ownerIdx < 0) return
      const oppositeIdx = (ownerIdx + Math.floor(n / 2)) % n
      const oppositeId = context.state.players[oppositeIdx]?.id
      if (oppositeId && spaceHasPlayer(round13Space, oppositeId)) return
      return {
        extraOptions: buildExtraOptions(round13Space),
        sourceCard: CARD_ID,
      }
    }

    return
  },
}

const buildExtraOptions = (round13Space: { id: string; nameKey: string }): ActionChoiceOption[] => [
  {
    value: `${OCCUPIED_SPACE_CHOICE_PREFIX}${round13Space.id}`,
    labelKey: round13Space.nameKey,
    sourceCard: CARD_ID,
  },
]

const cardImpl = {
  listeners: [computeArgsListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B129_Seatmate = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Seatmate',
    deck: 'B',
    number: 129,
    category: 'ACTIONS_BOOSTER',
    desc: ['You can use the action space on round space 13 even if it is occupied by one or more people of the players to your immediate left and right.'],
    cost: {},
    players: '3+',
  },
  impl: cardImpl,
})

export const B129_Seatmate_impl = B129_Seatmate.impl
