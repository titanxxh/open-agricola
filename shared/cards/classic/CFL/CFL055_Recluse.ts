import { filterActionSpacesByIds, isSyntheticLinkedOccupancy } from '../../../domain/space'
import { defineOccupationCard } from '../../card-source'
import { gainLeaf } from '../../helpers/pay-gain-node'
import { getBoardColumns } from '../../helpers/round-action-topology'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CFL055_Recluse'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state, player) => {
      for (const column of getBoardColumns(state)) {
        const people = filterActionSpacesByIds(state, column)
          .flatMap(space => space.takenBy)
          .filter(ref => !isSyntheticLinkedOccupancy(ref))
        if (people.length && people.every(ref => ref.playerId === player.id)) {
          return gainLeaf(CARD_ID, { food: 1 })
        }
      }
    },
  },
} satisfies CardImpl

export const CFL055_Recluse = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Recluse',
    deck: 'CFL',
    number: 55,
    players: '4+',
    desc: ['At the end of a Work phase, if one or more of your people are the only people in a column of the board, you receive 1 <FOOD>. You can receive at most 1 <FOOD> from this card each round.'],
    implemented: true,
    artUrl: 'assets/classic/CFL/CFL055.png',
  },
  impl: cardImpl,
})
