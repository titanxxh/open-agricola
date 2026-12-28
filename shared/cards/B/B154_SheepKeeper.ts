import { getAssignedAnimalsByType } from '../../domain/animals'
import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import { isCardFlagged } from '../helpers/card-state'
import { bonusVpLeaf, gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'B154_SheepKeeper'
const SHEEP = 7

const reward = (state: GameState, player: PlayerState): ActionFlow | undefined => {
  if (isCardFlagged(player, CARD_ID) || getAssignedAnimalsByType(player, state).sheep < SHEEP) return
  return {
    type: 'seq',
    children: [
      { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
      bonusVpLeaf(CARD_ID, 3),
      gainLeaf(CARD_ID, { food: 2 }),
    ],
  }
}

const animalsListener: CardListenerRegistration = {
  id: 'B154-sheep-keeper-animals',
  cardIds: [CARD_ID],
  events: ['farm.animalMoved', 'resource.moved'],
  scope: 'any',
  phases: ['after'],
  mandatory: true,
  handler: ({ state, ownerPlayer, player }) => {
    const owner = ownerPlayer ?? player
    const flow = reward(state, owner)
    if (flow) return { flow, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  prerequisiteCheck: (player, state) => getAssignedAnimalsByType(player, state).sheep < SHEEP,
  listeners: [animalsListener],
  effect: {
    id: CARD_ID,
    stageEligibility: { onRoundStart: (state, player) => reward(state, player) !== undefined },
    onRoundStart: reward,
    onBeforeEndGame: reward,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B154_SheepKeeper = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Sheep Keeper',
    deck: 'B',
    number: 154,
    category: 'POINTS_PROVIDER',
    desc: ['You can only play this card if you have less than 7 <SHEEP>. Once this game, when you have 7 <SHEEP> on your farm, you immediately get 3 bonus <SCORE> and 2 <FOOD>.'],
    cost: {},
    players: '4+',
    prerequisite: 'Less Than 7 Sheep',
    extraVp: true,
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const B154_SheepKeeper_impl = B154_SheepKeeper.impl
