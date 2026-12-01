import type { GameState, PlayerState } from '../../../contract/types'
import { computeAnimalZones, readAnimalCountsForZoneAssignment } from '../../../domain/animal-zones'
import { dispatchableGuests } from '../../../domain/guests'
import { availableWorkers } from '../../../domain/player'
import { defineMinorCard } from '../../card-source'
import { getWorkersHeldOnCard } from '../../helpers/card-held-workers'
import { readCardExtraData } from '../../helpers/card-state'
import { bonusVpLeaf } from '../../helpers/pay-gain-node'

const CARD_ID = 'CFL025_Cockaigne'

const canStayHome = (state: GameState, player: PlayerState): boolean => {
  const { food, grain, vegetable } = player.resources
  if (readCardExtraData<number>(player, CARD_ID, 'usedRound') !== undefined || food < 1 || grain < 1 || vegetable < 1) return false
  const farmyardAnimals = computeAnimalZones(player, state)
    .filter(zone => zone.zoneType !== 'card' || (zone.ownerPlayerId === player.id && (zone.farmPosition || zone.farmyardBacked)))
    .map(readAnimalCountsForZoneAssignment)
  return farmyardAnimals.some(animals => animals.sheep > 0) && farmyardAnimals.some(animals => animals.boar > 0)
}

export const CFL025_Cockaigne = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Cockaigne',
    deck: 'CFL',
    number: 25,
    cost: {},
    vp: 0,
    extraVp: true,
    prerequisite: 'At most 1 Occupation',
    occupationPrerequisites: { max: 1 },
    desc: ['Once during the game, when you have at least 1 <FOOD>, 1 <GRAIN>, and 1 <VEGETABLE> in your personal supply and 1 <SHEEP> and 1 <PIG> on your farmyard, you may choose not to place any people in a round and instead receive 7 bonus <SCORE>.'],
    implemented: true,
    artUrl: 'assets/classic/CFL/CFL025.png',
  },
  presentation: { counters: ['bonusVp'] },
  impl: {
    listeners: [{
      id: CARD_ID + '-stay-home',
      cardIds: [CARD_ID],
      actionSpaces: 'all',
      phases: ['isDoable'],
      handler: ({ actionSpaceUse, player, state }) => {
        if (actionSpaceUse?.newPlacement && readCardExtraData<number>(player, CARD_ID, 'usedRound') === state.round) {
          return { doable: false }
        }
      },
    }],
    effect: {
      id: CARD_ID,
      stageEligibility: { onEndPreparation: canStayHome },
      onEndPreparation: (state, player) => {
        if (!canStayHome(state, player)) return
        const heldWorkerIds = [...availableWorkers(state, player), ...dispatchableGuests(state, player)].map(person => person.id)
        return {
          type: 'seq',
          optional: true,
          promptKey: 'ui.cards.CFL025_Cockaigne.stayHome',
          children: [
            { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: 'usedRound', value: state.round } },
            { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: 'heldWorkerIds', value: heldWorkerIds } },
            { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'consume-pending-extra-turns' } },
            bonusVpLeaf(CARD_ID, 7),
          ],
        }
      },
      getStatePresentation: player => ({ heldWorkerId: getWorkersHeldOnCard(player, CARD_ID)[0] }),
    },
  },
})
