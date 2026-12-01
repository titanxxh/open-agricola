import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../../actions/helpers/placement-constants'
import { harvestRounds } from '../../../contract/state-constants'
import type { GameState } from '../../../contract/types'
import { definePlayerActionCard } from '../../card-source'
import { readCardExtraData } from '../../helpers/card-state'
import { createPlayerActionSpaces, definePlayerActionSpaceFlow, registerPlayerActionSpace } from '../../player-action-space'

const CARD_ID = 'CFL017_BobbinTable'

// Skipping your own harvest does not change when a global harvest begins.
const nextHarvestRound = ({ round, roundPhase }: GameState) => {
  const beforeHarvest = roundPhase === 'preparation' || roundPhase === 'work' || roundPhase === 'returning-home'
  return harvestRounds.find(harvest => beforeHarvest ? harvest >= round : harvest > round) ?? null
}

registerPlayerActionSpace({
  cardId: CARD_ID,
  access: 'owner',
  createDefinition: ownerId => definePlayerActionSpaceFlow({
    id: CARD_ID,
    nameKey: `cards.${CARD_ID}.name`,
    descriptionKey: `cardFaces.${CARD_ID}.description`,
    canBeExecutedByPlayer: (_state, player) => player.id === ownerId,
    flowFactory: ({ state }) => ({
      type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
      params: { kind: 'set-extra-data', key: 'untilHarvest', value: nextHarvestRound(state) },
    }),
  }),
})

export const CFL017_BobbinTable = definePlayerActionCard({
  meta: {
    id: CARD_ID, name: 'Bobbin Table', deck: 'CFL', number: 17,
    playerActionCardType: 'minor', cost: { wood: 1 },
    artUrl: 'assets/classic/CFL/CFL017.png',
    desc: ['This card is an additional action space for you only. Whenever you use this space, you may afterward (and until the next harvest) use action spaces even if they are occupied.'],
  },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: state => {
        const space = createPlayerActionSpaces(state).find(entry => entry.id === CARD_ID)
        if (space && !state.actionSpaces.some(entry => entry.id === CARD_ID)) state.actionSpaces.push(space)
      },
    },
    listeners: [{
      id: `${CARD_ID}-occupied`, cardIds: [CARD_ID], actions: ['place-farmer'], phases: ['computeArgs'],
      handler: ({ state, player }) => {
        if (readCardExtraData<number | null>(player, CARD_ID, 'untilHarvest') !== nextHarvestRound(state)) return
        return {
          sourceCard: CARD_ID,
          extraOptions: state.actionSpaces.filter(space => space.takenBy.length > 0).map(space => ({
            value: OCCUPIED_SPACE_CHOICE_PREFIX + space.id,
            labelKey: space.nameKey,
            sourceCard: CARD_ID,
          })),
        }
      },
    }],
  },
})
