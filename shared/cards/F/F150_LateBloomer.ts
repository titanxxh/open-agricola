import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import type { ActionHookRegistry } from '../../actions/hooks'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { computeAllowedPlacementSpaces } from '../../actions/helpers/placement-availability'
import { familyGrowthAction } from '../../actions/effects/family-growth'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { familySize } from '../../domain/player'
import { emptyResources } from '../../contract/state-constants'
import { getWorkerHeldOnCard, releaseWorkerFromCard } from '../helpers/card-held-workers'
import { readCardExtraData } from '../helpers/card-state'

const CARD_ID = 'F150_LateBloomer'
const ADULT = 'card_F150_LateBloomer_adult'
const DECLINED = 'declinedRound'
const actionContext = { holdNewbornOnCard: CARD_ID }

const heldNewborn = (player: PlayerState) => {
  const id = getWorkerHeldOnCard(player, CARD_ID)
  return player.workers.find(worker => worker.id === id && worker.isNewborn)
}

registerAdHocAction({
  id: ADULT,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_, player) => !!heldNewborn(player),
  execute: ({ player, eventSink }) => {
    const worker = heldNewborn(player)
    if (!worker) return { type: 'fail', errorKey: 'log.actionFail' }
    worker.isNewborn = false
    releaseWorkerFromCard(player, CARD_ID)
    eventSink?.emit<'worker.promoted'>({
      type: 'worker.promoted', sourceCardId: CARD_ID, playerId: player.id, workerId: worker.id, from: 'newborn', to: 'adult',
    })
    return { type: 'ok' }
  },
})

const canGrow = (state: GameState, player: PlayerState, actionHooks?: ActionHookRegistry) =>
  state.roundPhase === 'work'
  && state.players.every(other => other.id === player.id || familySize(other) > familySize(player))
  && isActionDoableInFlowContext({
    state, player, actionHooks, space: { ...familyGrowthAction, resources: { ...emptyResources }, takenBy: [] }, actionContext, sourceCard: CARD_ID,
    actionId: familyGrowthAction.id, action: familyGrowthAction, resolveAction: getActionDefinition,
  })

const growSteps = (): ActionFlow[] => [
  { type: 'leaf', actionId: 'family-growth', sourceCard: CARD_ID, actionContext },
  { type: 'leaf', actionId: ADULT, sourceCard: CARD_ID },
]

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
    handler: ({ state, player, actionHooks, pendingSourceCard }) => {
      if (pendingSourceCard !== CARD_ID && canGrow(state, player, actionHooks)) return { sourceCard: CARD_ID, flow: { type: 'seq', children: growSteps() } }
    },
  }],
  effect: {
    id: CARD_ID,
    contributeExtraTurn: (state, player, context) => {
      if (readCardExtraData<number>(player, CARD_ID, DECLINED) === state.round || !canGrow(state, player, context?.actionHooks)) return
      if (!computeAllowedPlacementSpaces(state, player, { actionHooks: context?.actionHooks, ignoreWorkerAvailability: true }).length) return
      return {
        type: 'xor', promptKey: 'ui.interactionFlowSelect', children: [
          { type: 'seq', choiceLabelKey: 'ui.interactionUseAbility', children: [
            ...growSteps(), { type: 'leaf', actionId: 'place-farmer', sourceCard: CARD_ID },
          ] },
          { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, choiceLabelKey: 'ui.interactionDecline',
            params: { kind: 'set-extra-data', key: DECLINED, value: state.round } },
        ],
      }
    },
  },
} satisfies CardImpl

export const F150_LateBloomer = defineOccupationCard({
  meta: {
    id: "F150_LateBloomer",
    name: "Late Bloomer",
    deck: "F",
    number: 150,
    category: "ACTIONS_BOOSTER",
    desc: ["During the Work Phase, if only you have the fewest People, you can immediately take a __Family Growth with Room Only__ action and move the Newborn to your House as an Adult."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  presentation: { heldWorker: true },
  impl: cardImpl,
})
