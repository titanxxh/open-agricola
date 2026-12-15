import { definePlayerActionCard } from '../card-source'
import { registerPlayerActionSpace, createPlayerActionSpaces, definePlayerActionSpaceFlow } from '../player-action-space'
import type { CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase } from '../../actions/hooks'
import type { ActionChoiceOption } from '../../contract/types'
import { STONE_OVEN_IDS } from '../helpers/major-copies'
import type { CardImpl } from '../registry'
import { readImprovementTypes } from '../../actions/effects/improvement'
import { filterAvailableMajorImprovementIds } from '../major/supply'

const CARD_ID = 'E161_ElderBaker'

const stoneOvenCandidateListener: CardListenerRegistration = {
  id: 'E161-elder-baker-compute-choice-candidates',
  cardIds: [CARD_ID],
  actions: ['improvement'],
  phases: ['computeChoiceCandidates' as ActionHookPhase],
  handler: (ctx) => {
    if (ctx.trueAction === false || ctx.actionContext?.trueAction === false) return
    const hasExplicitTypes = Array.isArray((ctx.params as { types?: unknown } | undefined)?.types)
      || Array.isArray(ctx.actionContext?.types)
    const types = !hasExplicitTypes && ctx.actionId === 'improvement'
      ? ['minor']
      : readImprovementTypes(ctx)
    if (types.length !== 1 || types[0] !== 'minor') return
    if (!ctx.player.occupationPlayed.includes(CARD_ID)) return
    const extraOptions: ActionChoiceOption[] = filterAvailableMajorImprovementIds(ctx.state, STONE_OVEN_IDS)
      .map(id => ({
        value: id,
        labelKey: `improvements.${id}.name`,
        sourceCard: CARD_ID,
      }))
    if (extraOptions.length === 0) return
    return { extraOptions, sourceCard: CARD_ID }
  },
}

registerPlayerActionSpace({
  cardId: CARD_ID,
  access: 'owner',
  createDefinition: (ownerId) => definePlayerActionSpaceFlow({
    id: CARD_ID,
    nameKey: 'cards.E161_ElderBaker.name',
    descriptionKey: 'cards.E161_ElderBaker.desc',
    canBeExecutedByPlayer: (_, player) => player.id === ownerId,
    flowFactory: () => ({ type: 'leaf', actionId: 'gain', sourceCard: CARD_ID, params: { grain: 3 } }),
  }),
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, _player) => {
      const newSpaces = createPlayerActionSpaces(state)
      for (const space of newSpaces) {
        if (!state.actionSpaces.some((s) => s.id === space.id)) {
          state.actionSpaces.push(space)
        }
      }
    },
  },
  listeners: [stoneOvenCandidateListener],
  reaches: STONE_OVEN_IDS,
} satisfies CardImpl

export const E161_ElderBaker = definePlayerActionCard({
  meta: {
    id: "E161_ElderBaker",
    name: "Elder Baker",
    deck: "E",
    number: 161,
    playerActionCardType: 'occupation',
    desc: ["This card is an action space for you only. When you use it, you get 3 <GRAIN>. You can build the __Stone Oven__ major improvement even when taking a __Minor Improvement__ action."],
    cost: {},
    players: "4+",
    category: 'CROP_PROVIDER',
  },
  impl: cardImpl,
})

export const E161_ElderBaker_impl = E161_ElderBaker.impl
