import { defineMinorCard } from '../card-source'
import { computePersonPlacements } from '../../actions/helpers/placement-availability'
import { workersAvailable } from '../../domain/player'
import { isSpaceOccupied } from '../../domain/space'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { isAccumulationSpace, isMillSpace } from '../helpers/action-space-categories'
import { canStartGrantedAction } from '../helpers/granted-action'
import { isUsedThisRound, markUsedThisRoundLeaf } from '../helpers/round-token'
import type { CardImpl } from '../registry'

const CARD_ID = 'W076_ConveyorChute'

const openAccumulationSpaceIds = ({ state, player, actionHooks }: CardListenerContext): string[] => {
  const enterable = new Set(computePersonPlacements(state, player, {
    actionHooks, sourceCard: CARD_ID, ignoreWorkerAvailability: workersAvailable(state, player) === 0,
  }).map(({ spaceId }) => spaceId))
  return state.actionSpaces
    .filter(space => enterable.has(space.id) && isAccumulationSpace(space) && !isSpaceOccupied(space))
    .map(({ id }) => id)
}

const listener: CardListenerRegistration = {
  id: 'W076-conveyor-chute-after-mill-space',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: 'all',
  handler: context => {
    const { state, player, space, actionHooks } = context
    if (state.roundPhase !== 'work' || !isMillSpace(space) || isUsedThisRound(state, player, CARD_ID)) return
    const constraints = openAccumulationSpaceIds(context)
    if (constraints.length === 0) return
    const placement = { actionId: 'place-farmer', actionContext: { constraints } }
    if (!canStartGrantedAction({ cardId: CARD_ID, ...placement }, state, player, actionHooks)) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [
          markUsedThisRoundLeaf(state, CARD_ID),
          { type: 'leaf', ...placement, sourceCard: CARD_ID },
        ],
      },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W076_ConveyorChute = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Conveyor Chute",
    deck: "W",
    number: 76,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per Round, after you use a Mill action space, you can immediately place another Person on an unoccupied accumulation space."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W076_ConveyorChute_impl = W076_ConveyorChute.impl
