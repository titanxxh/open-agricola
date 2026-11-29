import { countRoomAnimals } from '../../domain/animals'
import { getPastureAnimalCounts } from '../../domain/pasture'
import { defineMinorCard } from '../card-source'
import type { PlayerState, Pasture } from '../../contract/types'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'B051_DiggingSpade'
/**
 * B51 Digging Spade — Each time you use a clay accumulation space,
 * you also get a number of FOOD equal to the number of PIG (boar) in your farmyard.
 *
 * Rule: isBeforeCollectEvent($event, CLAY) → onPlayerPlaceFarmer
 * returns gainNode([FOOD => pigs]). Play-in-round-7-or-later is enforced via isBuyable
 * which we mirror via the inline `prerequisiteCheck` field below.
 */

const countBoarInFarmyard = (player: PlayerState): number => {
  const inHouse = countRoomAnimals(player, 'boar')
  const inStables = Object.values(player.stableAnimals ?? {}).reduce(
    (sum, assignment) => sum + (assignment.animalType === 'boar' ? assignment.animalCount : 0),
    0,
  )
  const inPastures = (player.pastures ?? []).reduce(
    (sum: number, p: Pasture) => sum + getPastureAnimalCounts(p).boar,
    0,
  )
  return inHouse + inStables + inPastures
}

const listener: CardListenerRegistration = {
  id: 'B51-digging-spade-before-collect-clay',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const gainPerRound = context.space?.gainPerRound ?? {}
    if ((gainPerRound.clay ?? 0) <= 0) return
    const pigs = countBoarInFarmyard(context.player)
    if (pigs <= 0) return
    return { flow: gainLeaf(CARD_ID, { food: pigs }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  // The reference isBuyable: turn < 7 → false.
  prerequisiteCheck: (_player, state) => {
    if (!state) return true
    return state.round >= 7
  },
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B051_DiggingSpade = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Digging Spade',
    deck: 'B',
    number: 51,
    category: 'FOOD_PROVIDER',
    desc: [
        'Each time you use a <CLAY> accumulation space, you also get a number of <FOOD> equal to the number of <PIG> in your farmyard.',
      ],
    cost: { wood: 1 },
    prerequisite: 'Play in Round 7 or Later',
  },
  impl: cardImpl,
})

export const B051_DiggingSpade_impl = B051_DiggingSpade.impl
