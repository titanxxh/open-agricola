import { defineMinorCard } from '../card-source'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { bakeBread, bakeBreadAction } from '../../actions/effects/bake-bread'
import type { ActionExecutionResult, ActionFlow, PlayerState } from '../../contract/types'
import { makeCardFieldImpl } from '../helpers/card-field'
import { getPlayerBakeRates } from '../helpers/exchange-registry'
import { incCounter } from '../helpers/card-state'
import { payLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F061_BakingField'
const BAKE = 'card_F061_BakingField_bake'
const cardField = { allowedCrops: ['grain'] as const, capacity: 1 }

const readBake = (params: Record<string, unknown> | undefined) => ({
  used: Array.isArray(params?.used) ? params.used.filter((id): id is string => typeof id === 'string') : [],
  take: typeof params?.take === 'number' ? params.take : 0,
})
const usableRates = (player: PlayerState, used: string[]) => getPlayerBakeRates(player)
  .filter(rate => used.filter(id => id === rate.cardId).length < rate.max)
const heldGrain = (player: PlayerState) => player.cardStates[CARD_ID]?.counters?.grain ?? 0
const bakeLeaf = (params: { used: string[] } | { take: number }): ActionFlow => ({
  type: 'leaf', actionId: BAKE, sourceCard: CARD_ID, params,
})
const releaseGrain = (player: PlayerState, amount: number) => {
  incCounter(player, CARD_ID, 'grain', -amount)
  player.resources.grain += amount
}
const returnGrain = (player: PlayerState): ActionExecutionResult => {
  const grain = heldGrain(player)
  releaseGrain(player, grain)
  return { type: 'flow', flow: payLeaf({ cardId: CARD_ID, cost: { grain } }) }
}

registerAdHocAction({
  id: BAKE,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: context => {
    const { player, params } = context
    const { take, used } = readBake(params)
    if (take > 0) {
      if (player.resources.grain < take) return { type: 'fail', errorKey: 'log.actionFail' }
      releaseGrain(player, -take)
      return { type: 'flow', flow: bakeLeaf({ used: [] }) }
    }
    const rates = usableRates(player, used)
    if (!rates.length) return returnGrain(player)
    const preview = bakeBreadAction.previewEffect?.({ ...context, player: { ...player, resources: { ...player.resources, grain: heldGrain(player) } } })
    const recipes = preview?.kind === 'bakeRecipes' ? preview.recipes : []
    return { type: 'request', promptKey: 'ui.interactionFlowSelect', request: { kind: 'choice', options: [
      ...rates.map(rate => ({ value: rate.cardId, labelKey: rate.labelKey, sourceCard: CARD_ID,
        effectPreview: recipes.find(recipe => recipe.sourceCard === rate.cardId)?.exchange })),
      { value: '__skip__', labelKey: 'ui.interactionDecline' },
    ] } }
  },
  resolveChoice: ({ player, params, eventSink }, choice) => {
    const { used } = readBake(params)
    if (choice === '__skip__') return returnGrain(player)
    if (!usableRates(player, used).some(rate => rate.cardId === choice)) return { type: 'fail', errorKey: 'log.actionFail' }
    releaseGrain(player, 1)
    const baked = bakeBread(player, choice, 1, { sourceActionId: BAKE, sourceCard: CARD_ID }, eventSink)
    return baked.type === 'ok' && heldGrain(player) > 0 ? { type: 'flow', flow: bakeLeaf({ used: [...used, choice] }) } : baked
  },
})

const cardImpl = {
  ...makeCardFieldImpl(CARD_ID, cardField, {
    onReap: ({ amount }) => amount > 0
      ? bakeLeaf({ take: amount }) : undefined,
  }),
  prerequisiteCheck: (player: PlayerState) => getPlayerBakeRates(player).length > 0,
}

export const F061_BakingField = defineMinorCard({
  meta: {
    id: "F061_BakingField",
    name: "Baking Field",
    deck: "F",
    number: 61,
    category: "FOOD_PROVIDER",
    desc: ["This card is a <FIELD> that can only grow <GRAIN>. Each time you harvest <GRAIN> from it, you must immediately bake it or return the <GRAIN> to the general supply."],
    cost: {},
    prerequisite: "2 Occupations and 1 <BAKE>-Improvement",
    occupationPrerequisites: { min: 2 },
    cardField: { allowedCrops: ['grain'], capacity: 1 },
    isField: true,
    implemented: true,
  },
  presentation: { cardFields: true },
  impl: cardImpl,
})
