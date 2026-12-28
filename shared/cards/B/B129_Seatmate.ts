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

    const seats = context.state.players.map(({ id }) => id)
    if (seats.length < 3) return
    const own = seats.indexOf(context.player.id)
    const neighbours = [seats[(own + 1) % seats.length], seats.at(own - 1)]
    if (seats.some((id) => !neighbours.includes(id) && spaceHasPlayer(round13Space, id))) return

    return { extraOptions: buildExtraOptions(round13Space), sourceCard: CARD_ID }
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
