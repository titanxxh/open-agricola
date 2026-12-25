import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import type { ActionHookRegistry } from '../../actions/hooks'
import { computeAllowedPlacementSpaces } from '../../actions/helpers/placement-availability'
import { newbornCount, workersAvailable } from '../../domain/player'
import { readCardExtraData } from '../helpers/card-state'

const CARD_ID = 'H092_SchoolDropout'
const BANNED = 'bannedRound'
const DECLINED = 'declinedRound'

const earlyRoundSpaces = (state: GameState) => state.roundActionOrder.slice(0, 6)

const canUseOffspring = (state: GameState, player: PlayerState, actionHooks?: ActionHookRegistry) =>
  state.roundPhase === 'work' && newbornCount(player) > 0
  && computeAllowedPlacementSpaces(state, player, { actionHooks, ignoreWorkerAvailability: true })
    .some(({ spaceId }) => !earlyRoundSpaces(state).includes(spaceId))

const mark = (state: GameState, key: string): ActionFlow => ({
  type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key, value: state.round },
})
const growUp = (state: GameState): ActionFlow[] => [
  mark(state, BANNED),
  { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'promote-first-newborn' } },
]

const cardImpl = {
  listeners: [
    {
      id: CARD_ID, cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
      handler: ({ state, player, actionHooks }) => {
        if (workersAvailable(state, player) > 0 && canUseOffspring(state, player, actionHooks)) {
          return { sourceCard: CARD_ID, flow: { type: 'seq', children: growUp(state) } }
        }
      },
    },
    {
      id: `${CARD_ID}-ban`, cardIds: [CARD_ID], globalQuery: true, phases: ['isDoable'],
      handler: ({ state, player, actionId }) => {
        if (readCardExtraData<number>(player, CARD_ID, BANNED) === state.round && earlyRoundSpaces(state).includes(actionId)) return { doable: false }
      },
    },
  ],
  effect: {
    id: CARD_ID,
    countExtraTurns: (state, player, context) => readCardExtraData<number>(player, CARD_ID, DECLINED) !== state.round
      && canUseOffspring(state, player, context?.actionHooks) ? newbornCount(player) : 0,
    contributeExtraTurn: (state, player, context) => {
      if (readCardExtraData<number>(player, CARD_ID, DECLINED) === state.round || !canUseOffspring(state, player, context?.actionHooks)) return
      return {
        type: 'xor', promptKey: 'ui.interactionFlowSelect', children: [
          { type: 'seq', choiceLabelKey: 'ui.interactionUseAbility', children: [
            ...growUp(state), { type: 'leaf', actionId: 'place-farmer', sourceCard: CARD_ID },
          ] },
          { ...mark(state, DECLINED), choiceLabelKey: 'ui.interactionDecline' },
        ],
      }
    },
  },
} satisfies CardImpl

export const H092_SchoolDropout = defineOccupationCard({
  meta: {
    id: "H092_SchoolDropout",
    name: "School Dropout",
    deck: "H",
    number: 92,
    category: "ACTIONS_BOOSTER",
    desc: ["You can place Offspring, as Adults, in the same Round you get them. If you do, you may no longer use any action spaces on Round spaces 1 to 6 that Round."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
