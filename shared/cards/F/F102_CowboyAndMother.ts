import { defineOccupationCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { animalKeysForState } from '../../contract/animals'
import { familySize } from '../../domain/player'
import { gainLeaf } from '../helpers/pay-gain-node'
import { readRoundRecord, spaceUseRecordListener } from '../helpers/round-record'
import type { CardImpl } from '../registry'

const CARD_ID = 'F102_CowboyAndMother'
type UsesByPlayer = Record<string, number>

const cardImpl = {
  listeners: [spaceUseRecordListener<UsesByPlayer>({
    cardId: CARD_ID,
    record: (uses = {}, { state, actor }) =>
      state.roundPhase === 'work' ? { ...uses, [actor.id]: (uses[actor.id] ?? 0) + 1 } : undefined,
  })],
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state, player) => {
      if (state.round < 4 || familySize(player) > 2) return
      if ((readRoundRecord<UsesByPlayer>(state, CARD_ID)?.[player.id] ?? 0) > 2) return
      const food = gainLeaf(CARD_ID, { food: 1 })
      if (state.round < 8) return food
      const children: ActionFlow[] = [food, ...animalKeysForState(state).map(animal => gainLeaf(CARD_ID, { [animal]: 1 }))]
      if (state.round >= 12) children.push({ type: 'leaf', actionId: 'plow', sourceCard: CARD_ID, actionContext: { trueAction: false } })
      return { type: 'xor', children }
    },
  },
} satisfies CardImpl

export const F102_CowboyAndMother = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Cowboy and Mother",
    deck: "F",
    number: 102,
    category: "GOODS_PROVIDER",
    desc: ["From Round 4/8/12 on, at the end of each Work Phase in which you have at most 2 People and have used at most 2 action spaces, you get your choice of 1 <FOOD>/1 Animal/1 <FIELD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F102_CowboyAndMother_impl = F102_CowboyAndMother.impl
