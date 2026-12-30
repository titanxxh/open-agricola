import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getOwnOrdinaryFenceReserveCount } from '../../domain/supply-tokens'
import { readFenceActionPolicy } from '../../actions/effects/fencing'
import type { BonusChoice } from '../../contract/types'
import { defaultFenceWoodCosts } from '../../domain/farmyard'
import { collectCardRuleContributions } from '../card-rule-contributions'

const CARD_ID = 'F088_FenceDealer'

const cardImpl = {
  prerequisiteCheck: p => getOwnOrdinaryFenceReserveCount(p) >= 3,
  effect: { id: CARD_ID, getRuleContributions: () => ({ reservedSupply: { fence: 3 } }) },
  listeners: [
    {
      id: 'fence-pricing-' + CARD_ID,
      cardIds: [CARD_ID],
      actions: ['fence'],
      phases: ['computeCosts'],
      fenceCostVariesBy: 'count',
      handler: ({ player, params, actionContext, trueAction }) => {
        const fences = params?.newFenceEdges
        if (!Array.isArray(fences) || fences.length < 2) return
        const palisades = params?.newPalisadeEdges
        const policy = readFenceActionPolicy(actionContext).costPolicy
        const woodPerFence = policy?.fence?.wood ?? defaultFenceWoodCosts.fence
        if (woodPerFence <= 0) return
        const otherWood = Math.max(0, policy?.fixedWood ?? 0) + (Array.isArray(palisades) ? palisades.length : 0)
          * (policy?.palisade?.wood ?? defaultFenceWoodCosts.palisade)
        const freeFences = trueAction === false ? 0 : collectCardRuleContributions(player)
          .reduce((total, contribution) => total + (contribution.freeFencesPerBuildAction ?? 0), 0)
        if (fences.length - freeFences < 2) return
        const unpairedWood = otherWood + freeFences * woodPerFence
        const choices: BonusChoice[] = [{ maxCost: { wood: unpairedWood + 2 * woodPerFence - 1 }, discount: {} }]
        for (let pairs = 1; pairs <= Math.floor((fences.length - freeFences) / 2); pairs++) {
          const minWood = unpairedWood + pairs * 2 * woodPerFence
          choices.push({
            minCost: { wood: minWood },
            maxCost: { wood: minWood + 2 * woodPerFence - 1 },
            discount: { wood: pairs * woodPerFence },
          })
        }
        delete choices.at(-1)!.maxCost
        return { bonuses: [{ choices, sources: [CARD_ID], trackChoiceIndex: false }] }
      },
    },
  ],
} satisfies CardImpl

export const F088_FenceDealer = defineOccupationCard({
  meta: {
    id: "F088_FenceDealer",
    name: "Fence Dealer",
    deck: "F",
    number: 88,
    category: "FARM_PLANNER",
    desc: ["When you play this card, immediately remove 3 <FENCE> in your supply from play. Each time you build <FENCE>, you can build every second <FENCE> at no cost, rounded down."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F088_FenceDealer_impl = F088_FenceDealer.impl
