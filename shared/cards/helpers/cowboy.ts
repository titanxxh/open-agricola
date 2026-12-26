import type { ActionFlow } from '../../contract/types'
import { hasCollectableResources } from '../../actions/effects/collect'
import { otherOccupiedSpaceGrants } from '../../actions/helpers/placement-availability'
import type { CardImpl } from '../registry'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import { buildCardAnimalZoneId } from '../../domain/animal-zones'
import { getFarmyardTilePositions, positionKey } from '../../domain/farm'
import { getUsedFarmyardTileKeys } from '../../domain/farmyard-usage'
import { gainLeaf } from './pay-gain-node'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'

const animals: Record<string, 'sheep' | 'boar' | 'cattle'> = {
  'sheep-market': 'sheep',
  'pig-market': 'boar',
  'cattle-market': 'cattle',
}

export const cowboyImpl = (cardId: string): CardImpl => {
  const take = `card_${cardId}_take`
  registerAdHocAction({
    id: take,
    nameKey: 'actions.gain.name',
    descriptionKey: 'actions.gain.description',
    roundAvailable: 1,
    gainPerRound: {},
    canBeExecutedByPlayer: () => true,
    execute: (context) => {
      const { space } = context
      const animal = animals[space.id]
      if (!animal) return { type: 'fail', errorKey: 'log.action' }
      const takeOne = gainLeaf(cardId, { [animal]: 1 })
      if (!hasCollectableResources({ state: context.state, space })) return { type: 'flow', flow: takeOne }
      const grants = otherOccupiedSpaceGrants(context, cardId)
      const free = grants.find(grant => !grant.occupiedSpaceCost)
      const choices = (free ? [free] : grants).map((grant): ActionFlow => ({
        type: 'seq',
        sourceCard: grant.sourceCard,
        choiceLabelKey: space.nameKey,
        children: [
          ...(grant.occupiedSpaceCost ? [grant.occupiedSpaceCost] : []),
          { type: 'leaf', actionId: 'collect' },
        ],
      }))
      return { type: 'flow', flow: choices.length ? { type: 'xor', children: [takeOne, ...choices] } : takeOne }
    },
  })
  return {
    effect: {
      id: cardId,
      onComputeAnimalZones: (player, zones) => {
        const used = getUsedFarmyardTileKeys(player)
        for (const tile of getFarmyardTilePositions(player).filter(
          (tile) => !used.has(positionKey(tile)),
        ))
          zones.push({
            id: buildCardAnimalZoneId(cardId, tile),
            zoneType: 'card',
            cardId: cardId,
            capacity: 2,
            animalCount: 0,
            farmPosition: tile,
            countsFarmyardSpaceAsUnused: true,
            displaySource: 'farm-position',
            occupiedZoneLimit: 1,
          })
      },
    },
    listeners: [
      {
        id: cardId + '-occupied',
        cardIds: [cardId],
        actions: ['place-farmer'],
        phases: ['computeArgs'],
        handler: ({ state }) => ({
          sourceCard: cardId,
          extraOptions: state.actionSpaces
            .filter((s) => animals[s.id] && s.takenBy.length > 0)
            .map((s) => ({
              value: OCCUPIED_SPACE_CHOICE_PREFIX + s.id,
              labelKey: s.nameKey,
              sourceCard: cardId,
            })),
        }),
      },
      {
        id: cardId + '-animal',
        cardIds: [cardId],
        actionSpaces: Object.keys(animals),
        phases: ['computeReplace'],
        handler: ({ space, player, actionSpaceUse, actionContext }) => {
          const person = actionSpaceUse?.personUse?.workerId ?? (actionContext?.viaCardJump === true
            ? actionContext.workerId
            : actionContext?.moveFarmerWorkerId ?? actionContext?.placedWorkerId ?? actionContext?.workerId)
          if (
            actionContext?.checkedReplaceAction ||
            !space.takenBy.some((ref) => ref.playerId !== player.id || ref.workerId !== person)
          )
            return
          return { actionId: take, sourceCard: cardId }
        },
      },
    ],
  }
}
