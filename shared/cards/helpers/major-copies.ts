import type { ActionFlow, PlayerState } from '../../contract/types'
import { getMajorCardMetadata } from '../major/metadata'
import { isMinorCardId, isOccupationCardId, occupationStandsInForMajor } from './card-type'
import { isImprovementPledged } from '../../domain/pledged-improvement'

export const JOINERY_IDS: readonly string[] = ['Major_Joinery', 'Major_Joinery2']
export const POTTERY_IDS: readonly string[] = ['Major_Pottery', 'Major_Pottery2']
export const BASKETMAKER_IDS: readonly string[] = ['Major_Basket', 'Major_Basket2']
export const WORKSHOP_IDS: readonly string[] = [...JOINERY_IDS, ...POTTERY_IDS, ...BASKETMAKER_IDS]

export const WELL_IDS: readonly string[] = ['Major_Well', 'Major_Well2']
export const STONE_OVEN_IDS: readonly string[] = ['Major_StoneOven', 'Major_StoneOven2']
export const OVEN_IDS: readonly string[] = ['Major_ClayOven', 'Major_ClayOven2', ...STONE_OVEN_IDS]
export const FIREPLACE_IDS: readonly string[] = ['Major_Fireplace1', 'Major_Fireplace2', 'Major_Fireplace3']
export const COOKING_HEARTH_IDS: readonly string[] = ['Major_CookingHearth1', 'Major_CookingHearth2', 'Major_CookingHearth3']

export const returnableCopies = (player: PlayerState, ids: readonly string[]) =>
  [
    ...ids.filter(id => player.improvements.includes(id) && !isImprovementPledged(player, id)),
    ...player.occupationPlayed.filter(id => occupationStandsInForMajor(id, ids)),
  ]

const nameKeyOf = (cardId: string) => {
  const group = isOccupationCardId(cardId) ? 'occupations' : isMinorCardId(cardId) ? 'minorImprovements' : 'improvements'
  return `${group}.${cardId}.name`
}

export const majorCopyLabel = (cardId: string) => {
  const number = getMajorCardMetadata(cardId)?.number
  return `{card:${cardId}}${number ? ` #${number}` : ''}`
}

export const returnCopyChoices = (sourceCard: string, copies: readonly string[]): ActionFlow[] =>
  copies.map(cardId => {
    const sameName = copies.some(other => other !== cardId
      && getMajorCardMetadata(other)?.name === getMajorCardMetadata(cardId)?.name)
    return {
      type: 'leaf',
      actionId: 'special-effect',
      sourceCard,
      ...(sameName
        ? { choiceLabelKey: 'ui.interactionUseCard', choiceLabelParams: { card: majorCopyLabel(cardId) } }
        : { choiceLabelKey: nameKeyOf(cardId) }),
      params: { kind: 'return-card-to-board', cardId },
    }
  })
