import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { newbornCount } from '../../domain/player'
import { getOccupationActionCost, hasPlayableOccupationChoice } from '../../actions/effects/occupation'
import { gainLeaf } from '../helpers/pay-gain-node'
import { isLessonsSpaceId, PRIVATE_SCHOOL_ID } from '../helpers/lessons-spaces'
import { evaluateWithGrantedResources } from '../helpers/reserved-resources'

const CARD_ID = 'H097_PrimarySchoolTeacher'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onAfterReturnHome: (s, p, ctx) => {
      if (!newbornCount(p)) return
      const gain = gainLeaf(CARD_ID, { food: 2 })
      const prices = new Set<number>()
      const choices = s.actionSpaces.flatMap(space => {
        if (!isLessonsSpaceId(space.id) || (space.id === PRIVATE_SCHOOL_ID && !p.minorPlayed.includes(PRIVATE_SCHOOL_ID))) return []
        const exactCost = getOccupationActionCost(p, space.id)
        const price = exactCost.food ?? 0
        if (prices.has(price) || !evaluateWithGrantedResources(s, p, { food: 2 }, (state, player) =>
          hasPlayableOccupationChoice(state, player, space.id, { exactCost }, ctx?.actionHooks))) return []
        prices.add(price)
        return [{ type: 'leaf' as const, actionId: 'occupation', sourceCard: CARD_ID,
          params: { exactCost }, choiceLabelKey: space.nameKey }]
      })
      if (!choices.length) return gain
      return { type: 'seq', children: [gain, choices.length === 1
        ? { ...choices[0]!, optional: true } : { type: 'xor', optional: true, children: choices }] }
    },
  },
} satisfies CardImpl

export const H097_PrimarySchoolTeacher = defineOccupationCard({
  meta: {
    id: "H097_PrimarySchoolTeacher",
    name: "Primary School Teacher",
    deck: "H",
    number: 97,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of the Returning Home Phase of each Round in which you have at least 1 Newborn, you get 2 <FOOD> and you can use the effect of a __Lessons__ action space."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H097_PrimarySchoolTeacher_impl = H097_PrimarySchoolTeacher.impl
