import { defineOccupationCard } from '../card-source'
import { familySize } from '../../domain/player'
import { getExtraRoomCapacity } from '../card-effects'
import type { CardImpl } from '../registry'
import { canStartAfterFee } from '../helpers/granted-action'

const CARD_ID = 'C092_AutumnMother'

const cardImpl = {
  effect: {
  id: CARD_ID,
  onBeforeHarvest: (state, player, context) => {
    if (player.rooms + getExtraRoomCapacity(player) <= familySize(player)) return
    if (!canStartAfterFee({ cardId: CARD_ID, fee: { food: 3 }, actionId: 'family-growth' }, state, player, context?.actionHooks)) return

    return {
      type: 'seq',
      optional: true,
      children: [
        { type: 'leaf', actionId: 'pay', params: { food: 3 }, sourceCard: CARD_ID },
        { type: 'leaf', actionId: 'family-growth', sourceCard: CARD_ID },
      ],
    }
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C092_AutumnMother = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Autumn Mother",
    deck: "C",
    number: 92,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately before each harvest, if you have room in your house, you can take a __Family Growth__ action for 3 <FOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const C092_AutumnMother_impl = C092_AutumnMother.impl
