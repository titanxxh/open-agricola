import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { ActionChoiceOption } from '../../contract/types'
import { findActionSpaceById } from '../../domain/space'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import { isAccumulationSpace } from '../helpers/action-space-categories'
import { readRoundRecord, spaceUseRecordListener } from '../helpers/round-record'
import type { CardImpl } from '../registry'

const CARD_ID = 'A025_Bassinet'
const MEETING_PLACE_ID = 'meeting-place'

const firstNonAccumulationSpaceListener = spaceUseRecordListener<string>({
  cardId: CARD_ID,
  record: (first, { state, space }) =>
    first === undefined && state.roundPhase === 'work' && !isAccumulationSpace(space)
      && space.takenBy.some(worker => !worker.synthetic) ? space.id : undefined,
})

const computeArgsListener: CardListenerRegistration = {
  id: 'A25-bassinet-compute-args-place-farmer',
  cardIds: [CARD_ID],
  phases: ['computeArgs' as ActionHookPhase],
  actions: ['place-farmer'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.state.roundPhase !== 'work') return
    const targetId = readRoundRecord<string>(context.state, CARD_ID)
    if (!targetId) return
    if (targetId === MEETING_PLACE_ID) return
    if ((findActionSpaceById(context.state, targetId)?.takenBy.length ?? 0) !== 1) return
    const space = context.state.actionSpaces.find((s) => s.id === targetId)
    if (!space) return
    if (!space.canBeExecutedByPlayer(context.state, context.player, { actionHooks: context.actionHooks })) return
    const extraOptions: ActionChoiceOption[] = [
      { value: `${OCCUPIED_SPACE_CHOICE_PREFIX}${targetId}`, labelKey: space.nameKey },
    ]
    return { extraOptions, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [firstNonAccumulationSpaceListener, computeArgsListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A025_Bassinet = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Bassinet',
    deck: 'A',
    number: 25,
    category: 'ACTIONS_BOOSTER',
    desc: [
        'You can place a(nother) person on the first non-accumulating action space used in each work phase, if there is only 1 person, including newborns, on that space. (There can never be two people on __Meeting Place__.)',
      ],
    cost: { wood: 1, reed: 1 },
    vp: 0,
  },
  impl: cardImpl,
})

export const A025_Bassinet_impl = A025_Bassinet.impl
