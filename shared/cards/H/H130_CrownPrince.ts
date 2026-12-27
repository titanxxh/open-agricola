import { defineOccupationCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { hasLegalPlaceFarmerTargets } from '../../actions/effects/place-farmer'
import { peopleLeftToPlace } from '../../actions/guest-turns'
import { availableWorkers } from '../../domain/player'
import { dispatchableGuests } from '../../domain/guests'
import { findActionSpaceById } from '../../domain/space'
import type { CardListenerContext } from '../card-listeners'
import { readCardExtraData } from '../helpers/card-state'
import { getWorkersHeldOnCard } from '../helpers/card-held-workers'
import { canUseLinkedSpace, createLinkedSpaceUseLeaf } from '../helpers/linked-space-use'
import type { CardImpl } from '../registry'

const CARD_ID = 'H130_CrownPrince'
const royalSpaces = (order: readonly (string | null)[]) => order.slice(10, 14).filter(id => id !== null)

const setExtra = (key: string, value: unknown): ActionFlow => ({
  type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key, value },
})

const isOwnUse = (context: CardListenerContext) =>
  context.sourceCard === CARD_ID || context.actionContext?.sourceCard === CARD_ID || context.actionContext?.crownPrince === true

const cardImpl = {
  listeners: [
    {
      id: `${CARD_ID}-next`, cardIds: [CARD_ID], actionSpaces: 'all', phases: ['after'], mandatory: true,
      handler: context => {
        const { state, player, actionSpaceUse } = context
        const person = actionSpaceUse?.personUse
        if (!person || state.round !== 14 || !isOwnUse(context)) return
        const children: ActionFlow[] = []
        if (readCardExtraData(player, CARD_ID, 'usedRound') !== 14) {
          const unused = [...availableWorkers(state, player), ...dispatchableGuests(state, player)]
            .map(entry => entry.id).filter(workerId => workerId !== person.workerId)
          children.push(setExtra('usedRound', 14), setExtra('heldWorkerIds', [...unused, person.workerId]),
            { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'consume-pending-extra-turns' } })
        }
        const next = royalSpaces(state.roundActionOrder).flatMap(targetSpaceId => {
          const use = { sourceCard: CARD_ID, targetSpaceId, personUse: { workerId: person.workerId, placementOrdinal: person.placementOrdinal } }
          return canUseLinkedSpace(context, use)
            ? [{ ...createLinkedSpaceUseLeaf(use), choiceLabelKey: findActionSpaceById(state, targetSpaceId)?.nameKey }] : []
        })
        if (next.length === 1) children.push({ ...next[0]!, optional: true })
        if (next.length > 1) children.push({ type: 'xor', optional: true, children: next })
        if (children.length > 0) return { sourceCard: CARD_ID, flow: { type: 'seq', children } }
      },
    },
    {
      id: `${CARD_ID}-done`, cardIds: [CARD_ID], actionSpaces: 'all', phases: ['isDoable'],
      handler: ({ actionSpaceUse, player, state }) => {
        if (actionSpaceUse?.newPlacement && readCardExtraData(player, CARD_ID, 'usedRound') === state.round) return { doable: false }
      },
    },
  ],
  effect: {
    id: CARD_ID,
    onBeforeWork: (state, player, context) => {
      if (state.round !== 14 || peopleLeftToPlace(state, player, context?.actionHooks) <= 0) return
      const actionContext = { constraints: royalSpaces(state.roundActionOrder), crownPrince: true }
      if (!hasLegalPlaceFarmerTargets(state, player, context?.actionHooks, CARD_ID, actionContext)) return
      return { type: 'leaf', actionId: 'place-farmer', optional: true, sourceCard: CARD_ID, actionContext }
    },
    getStatePresentation: player => ({ heldWorkerId: getWorkersHeldOnCard(player, CARD_ID).slice(0, -1)[0] }),
  },
} satisfies CardImpl

export const H130_CrownPrince = defineOccupationCard({
  meta: {
    id: "H130_CrownPrince",
    name: "Crown Prince",
    deck: "H",
    number: 130,
    category: "ACTIONS_BOOSTER",
    desc: ["Before the start of the 14th Work Phase, you can use the action spaces of Rounds 11 to 14 with only 1 Person, in any order. This concludes that Work Phase for you."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})
