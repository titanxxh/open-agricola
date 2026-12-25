import { defineOccupationCard } from '../card-source'
import { PaymentSolver } from '../../actions/payment'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { PaymentResourceMap, ComplexCost } from '../../contract/types'
import { isPaymentResourceKey } from '../../contract/resource-keys'

const CARD_ID = 'H122_BrickBuilder'

const swap = { from: { clay: 1 }, to: { stone: 1 }, scope: 'action' as const, max: 1 }

export const H122_BrickBuilder = defineOccupationCard({
  meta: {
    id: "H122_BrickBuilder",
    name: "Brick Builder",
    deck: "H",
    number: 122,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you have to pay <STONE>, you can replace at most 1 <STONE> with 1 <CLAY>. Each time after you take a __Bake Bread__ action, you get 2 <CLAY>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: {
    modifiers: [
      { ...swap, type: 'trade', cardId: CARD_ID, appliesTo: ['construct', 'renovation', 'fencing', 'stables', 'plow'] },
    ],
    listeners: [
      {
        id: CARD_ID + '-cards',
        cardIds: [CARD_ID],
        actions: ['improvement', 'occupation'],
        phases: ['computeCosts'],
        handler: () => ({ trades: [{ ...swap, source: CARD_ID, sourceId: CARD_ID }] }),
      },
      {
        id: CARD_ID + '-bake',
        cardIds: [CARD_ID],
        actions: ['bake-bread'],
        phases: ['after'],
        requiresTrueAction: true,
        mandatory: true,
        handler: () => ({ flow: gainLeaf(CARD_ID, { clay: 2 }) }),
      },
      {
        id: CARD_ID + '-standalone',
        cardIds: [CARD_ID],
        actions: ['pay'],
        phases: ['isDoable', 'computeReplace'],
        handler: ({ state, player, params, actionContext, phase, sourceCard, doable }) => {
          if (!params || params.costType !== undefined || actionContext?.checkedReplaceAction) return
          if (!params.cost && !Object.keys(params).every(isPaymentResourceKey)) return
          const raw = (params.cost ?? params) as PaymentResourceMap | ComplexCost
          const cost: ComplexCost = PaymentSolver.isComplexCost(raw) ? raw : { fee: raw }
          if (
            cost.trades?.some(t => t.sourceId === CARD_ID) ||
            ![cost.fee, cost.unitFee, ...(cost.fees ?? [])].some(f => f?.stone)
          )
            return
          const adjusted: ComplexCost = {
            ...cost,
            trades: [
              ...(cost.trades ?? []),
              { ...swap, source: CARD_ID, sourceId: CARD_ID, groupId: CARD_ID, groupMin: 1, groupMax: 1 },
            ],
          }
          if (
            !PaymentSolver.hasPaymentOption(state, state.players.indexOf(player), adjusted, {
              costType: 'none',
              actionId: 'pay',
            })
          )
            return
          if (phase === 'isDoable') return doable ? undefined : { doable: true }
          return {
            decline: true,
            sourceCard: CARD_ID,
            alternativeFlow: {
              type: 'leaf',
              actionId: 'pay',
              sourceCard: sourceCard ?? CARD_ID,
              params: JSON.parse(JSON.stringify({ ...(params.cost ? params : {}), cost: adjusted })),
            },
          }
        },
      },
    ],
  },
})
