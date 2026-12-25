import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { createEventQuery } from '../../events/query'
import { makeCardFieldImpl } from '../helpers/card-field'
import { getPlayerBakeRates } from '../helpers/exchange-registry'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { payLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F061_BakingField'
const BAKE = 'card_F061_BakingField_bake'
const PENDING = 'pendingBake'
const cardField = { allowedCrops: ['grain'] as const, capacity: 1 }

const pendingBake = (player: PlayerState) =>
  readCardExtraData<{ harvested: number; setAside: number } | null>(player, CARD_ID, PENDING) ?? undefined
const bakeLeaf = (params: { harvested: number } | { baked: number }): ActionFlow => ({
  type: 'leaf', actionId: BAKE, sourceCard: CARD_ID, params,
})

registerAdHocAction({
  id: BAKE,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ player, params }) => {
    if (typeof params?.harvested === 'number') {
      const { harvested } = params
      if (player.resources.grain < harvested) return { type: 'fail', errorKey: 'log.actionFail' }
      writeCardExtraData(player, CARD_ID, PENDING, { harvested, setAside: player.resources.grain - harvested })
      player.resources.grain = harvested
      const bake: ActionFlow[] = getPlayerBakeRates(player).length
        ? [{ type: 'leaf', actionId: 'bake-bread', sourceCard: CARD_ID, optional: true }] : []
      return { type: 'flow', flow: { type: 'seq', children: [...bake, bakeLeaf({ baked: 0 })] } }
    }
    const pending = pendingBake(player)
    if (!pending) return { type: 'ok' }
    const baked = typeof params?.baked === 'number' ? params.baked : 0
    const unbaked = Math.min(player.resources.grain, Math.max(0, pending.harvested - baked))
    writeCardExtraData(player, CARD_ID, PENDING, null)
    player.resources.grain += pending.setAside
    return unbaked > 0 ? { type: 'flow', flow: payLeaf({ cardId: CARD_ID, cost: { grain: unbaked } }) } : { type: 'ok' }
  },
})

const cardImpl = {
  ...makeCardFieldImpl(CARD_ID, cardField, {
    onReap: ({ amount }) => amount > 0 ? bakeLeaf({ harvested: amount }) : undefined,
    extraListeners: [{
      id: `${CARD_ID}-settle`, cardIds: [CARD_ID], actions: ['bake-bread'], phases: ['immediatelyAfter'], mandatory: true,
      handler: ctx => {
        if (!pendingBake(ctx.player)) return
        const baked = createEventQuery(ctx.ownActionEvents ?? ctx.actionEvents ?? []).filter('resource.exchanged')
          .reduce((sum, event) => sum + (event.paid.grain ?? 0), 0)
        return { sourceCard: CARD_ID, flow: bakeLeaf({ baked }) }
      },
    }],
  }),
  prerequisiteCheck: player => getPlayerBakeRates(player).length > 0,
} satisfies CardImpl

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
