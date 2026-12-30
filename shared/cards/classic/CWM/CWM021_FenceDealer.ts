import { readFenceActionPolicy } from '../../../actions/effects/fencing'
import type { BonusChoice } from '../../../contract/types'
import { defaultFenceWoodCosts } from '../../../domain/farmyard'
import { collectCardRuleContributions } from '../../card-rule-contributions'
import { defineOccupationCard } from '../../card-source'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM021_FenceDealer'

const cardImpl = {
  effect: { id: CARD_ID, getRuleContributions: () => ({ reservedSupply: { fence: 3 } }) },
  listeners: [
    {
      id: 'fence-pricing-' + CARD_ID,
      previousIds: [CARD_ID + '-two-for-one'],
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

export const CWM021_FenceDealer = defineOccupationCard({
  meta: {
    id: 'CWM021_FenceDealer',
    name: "Fence Dealer",
    deck: 'CWM',
    number: 21,
    desc: ["You may build only 12 <FENCE>. Each <WOOD> you pay for <FENCE> builds 2 <FENCE>."],
    cost: {},
    vp: 0,
    prerequisite: "",
    players: '1+',
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM021.png',
  },
  impl: cardImpl,
})

export const CWM021_FenceDealer_impl = CWM021_FenceDealer.impl
