import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { selectedRenovationTarget, sourcedMandatoryBonusChoices } from '../helpers/renovation-cost'

const CARD_ID = 'G013_Engineering'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', sourceCard: CARD_ID, actionId: 'renovate-house', optional: true }),
  },
  listeners: [{
    id: CARD_ID + '-discount', cardIds: [CARD_ID], actions: ['renovate-house'], phases: ['computeCosts'],
    handler: ctx => {
      if (ctx.sourceCard !== CARD_ID || ctx.state.round < 2) return
      const target = selectedRenovationTarget(ctx)
      if (!target) return
      const n = Math.min(ctx.state.round - 1, ctx.player.rooms + 1)
      const choices = [{ reed: 1, [target]: n - 1 }]
      if (n <= ctx.player.rooms) choices.push({ reed: 0, [target]: n })
      return { bonuses: [sourcedMandatoryBonusChoices(CARD_ID, choices)] }
    },
  }],
} satisfies CardImpl

export const G013_Engineering = defineMinorCard({
  meta: {
    id: "G013_Engineering",
    name: "Engineering",
    deck: "G",
    number: 13,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately take a __Renovation__ action, paying 1 Building Resource of your choice less for each completed Round of the game."],
    cost: {},
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
    implemented: true,
  },
  impl: cardImpl,
})

export const G013_Engineering_impl = G013_Engineering.impl
