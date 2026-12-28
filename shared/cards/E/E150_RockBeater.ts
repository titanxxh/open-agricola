import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { ActionChoiceOption } from '../../contract/types'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import type { CardImpl } from '../registry'
import { constructUnitDiscountTrade, constructedRoomMaterial } from '../helpers/construct-cost'

const CARD_ID = 'E150_RockBeater'
const STONE_MARKET_IDS: readonly string[] = ['resource-market-4', 'resource-market-56']

const computeArgsListener: CardListenerRegistration = {
  id: 'E150-rock-beater-compute-args-place-farmer',
  cardIds: [CARD_ID],
  phases: ['computeArgs' as ActionHookPhase],
  actions: ['place-farmer'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const space = context.state.actionSpaces.find(({ id }) => STONE_MARKET_IDS.includes(id))
    if (!space || !space.takenBy.some(worker => worker.playerId !== context.player.id)) return
    if (!space.canBeExecutedByPlayer(context.state, context.player, { actionHooks: context.actionHooks })) return
    const extraOptions: ActionChoiceOption[] = [
      {
        value: `${OCCUPIED_SPACE_CHOICE_PREFIX}${space.id}`,
        labelKey: space.nameKey,
        sourceCard: CARD_ID,
      },
    ]
    return { extraOptions, sourceCard: CARD_ID }
  },
}

const constructCostListener: CardListenerRegistration = {
  id: 'E150-rock-beater-compute-costs-construct',
  cardIds: [CARD_ID],
  phases: ['computeCosts' as ActionHookPhase],
  actions: ['construct'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (constructedRoomMaterial(context) !== 'stone') return
    return { trades: [constructUnitDiscountTrade(CARD_ID, { stone: 2 })] }
  },
}

const cardImpl = {
  listeners: [computeArgsListener, constructCostListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E150_RockBeater = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Rock Beater',
    deck: 'E',
    number: 150,
    category: 'ACTIONS_BOOSTER',
    desc: [
        'You can use an action space providing both <STONE> and a different building resource even if it is occupied by another player. <STONE> rooms cost you 2 <STONE> less each.',
      ],
    cost: {},
    players: '4+',
  },
  impl: cardImpl,
})

export const E150_RockBeater_impl = E150_RockBeater.impl
