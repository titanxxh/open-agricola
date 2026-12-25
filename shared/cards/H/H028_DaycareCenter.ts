import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { canUseLinkedSpace, createLinkedSpaceUseLeaf } from '../helpers/linked-space-use'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import { isLessonsSpaceId, LESSONS_SPACE_IDS } from '../helpers/lessons-spaces'
import { payLeaf } from '../helpers/pay-gain-node'
import { isCardFlagged } from '../helpers/card-state'
import { hasPlayableOccupationChoice } from '../../actions/effects/occupation'
import { nextUserCollects } from '../helpers/next-user-goods'
import { isSpaceOccupied } from '../../domain/space'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'H028_DaycareCenter'

const flag = (value: boolean): ActionFlow => ({
  type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', params: { kind: 'set-flag', flag: value },
})

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-lesson', cardIds: [CARD_ID], actionSpaces: ['wish-children'], phases: ['after'],
    handler: ctx => {
      const personUse = ctx.actionSpaceUse?.personUse
      if (!personUse || !ctx.player.resources.wood) return
      const options = ctx.state.actionSpaces.flatMap(a => {
        if (!isLessonsSpaceId(a.id) || isSpaceOccupied(a)) return []
        const use = { sourceCard: CARD_ID, targetSpaceId: a.id, personUse: { workerId: personUse.workerId, placementOrdinal: personUse.placementOrdinal } }
        if (!evaluateWithReservedResources(ctx.state, ctx.player, { wood: 1 }, (state, player) =>
          canUseLinkedSpace({ state, player, actionHooks: ctx.actionHooks }, use))) return []
        return [{ type: 'seq' as const, choiceLabelKey: a.nameKey, children: [
          payLeaf({ cardId: CARD_ID, cost: { wood: 1 } }),
          flag(true), createLinkedSpaceUseLeaf(use), flag(false),
          { type: 'leaf' as const, actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'add-resource-to-space', spaceId: a.id, resource: 'wood', amount: 1 } },
        ] }]
      })
      if (options.length) return { sourceCard: CARD_ID, flow: options.length === 1
        ? { ...options[0]!, optional: true } : { type: 'xor', optional: true, children: options } }
    },
  }, {
    id: CARD_ID + '-admit', cardIds: [CARD_ID], actionSpaces: [...LESSONS_SPACE_IDS], phases: ['isDoable'],
    handler: ctx => {
      if (ctx.sourceCard !== CARD_ID && ctx.actionContext?.sourceCard !== CARD_ID) return
      return { doable: hasPlayableOccupationChoice(ctx.state, ctx.player, ctx.space.id, { exactCost: {} }, ctx.actionHooks) }
    },
  }, {
    id: CARD_ID + '-free', cardIds: [CARD_ID], actions: ['occupation'], phases: ['computeCosts'],
    cardCostCandidateMandatory: true,
    deriveCardCostCandidate: ({ player }, c) => isCardFlagged(player, CARD_ID) && !c.sources.includes(CARD_ID)
      ? { resources: {}, originalFeeIndex: c.originalFeeIndex, sources: [CARD_ID] } : null,
  }, nextUserCollects(CARD_ID, 'wood')],
} satisfies CardImpl

export const H028_DaycareCenter = defineMinorCard({
  meta: {
    id: "H028_DaycareCenter",
    name: "Daycare Center",
    deck: "H",
    number: 28,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time after you use the __Wish for Children__ action space when a __Lessons__ action space is unoccupied, you can use the latter without paying an Occupation cost if you place 1 <WOOD> on it."],
    cost: { wood: 1, clay: 1 },
    vp: 1,
    implemented: true,
  },
  impl: cardImpl,
})

export const H028_DaycareCenter_impl = H028_DaycareCenter.impl
