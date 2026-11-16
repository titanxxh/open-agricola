import type { PlayerState } from '../../contract/types'
import { getRegisteredMinorImprovement, getRegisteredOccupation } from '../registry-display'
import type { CardDefinition, CardType } from '../../contract/cards'
import { getMajorCardMetadata as getMajorCard } from '../major/metadata'

export const getCardPrimaryType = (cardId: string, player?: PlayerState): CardType | null => {
  const override = player?.improvementTypeOverrides?.[cardId]
  if (override) return override
  if (getMajorCard(cardId)) return 'major'
  if (getRegisteredMinorImprovement(cardId)) return 'minor'
  if (getRegisteredOccupation(cardId)) return 'occupation'
  return null
}

export const isMajorCardId = (cardId: string): boolean =>
  getCardPrimaryType(cardId) === 'major'

export const isMinorCardId = (cardId: string): boolean =>
  getCardPrimaryType(cardId) === 'minor'

export const isOccupationCardId = (cardId: string): boolean =>
  getCardPrimaryType(cardId) === 'occupation'

const getAlsoCountsAs = (cardId: string): CardType[] | undefined =>
  getRegisteredMinorImprovement(cardId)?.alsoCountsAs
  ?? getRegisteredOccupation(cardId)?.alsoCountsAs

export const cardCountsAs = (cardId: string, asType: CardType, player?: PlayerState): boolean => {
  const override = player?.improvementTypeOverrides?.[cardId]
  if (override) return override === asType
  if (getCardPrimaryType(cardId) === asType) return true
  return getAlsoCountsAs(cardId)?.includes(asType) ?? false
}

export const collectCardsAs = (
  player: PlayerState,
  asType: CardType,
): string[] => {
  const seen = new Set<string>()
  const all = [
    ...player.improvements,
    ...player.minorPlayed,
    ...player.occupationPlayed,
  ]
  for (const id of all) {
    if (cardCountsAs(id, asType, player)) seen.add(id)
  }
  return [...seen]
}

export type CardCapability =
  | 'preventsHandDiscard'
  | 'forbidsHarvestFieldPhaseSkip'
  | 'fireplaceIdentity'
  | 'cookingHearthIdentity'
  | 'ovenIdentity'
  | 'joineryIdentity'
  | 'potteryIdentity'
  | 'basketmakerIdentity'
  | 'replacesPotteryBonus'
  | 'wellIdentity'
  | 'animalHolder'
  | 'blocksHouseAnimalZones'
  | 'blocksRenovation'

export type PlayedCardDefinitionOptions = {
  asType?: CardType
}

export const getCardDefinitionById = (cardId: string): CardDefinition | undefined =>
  getMajorCard(cardId)
  ?? getRegisteredMinorImprovement(cardId)
  ?? getRegisteredOccupation(cardId)

export const getPlayedCardDefinitions = (
  player: PlayerState,
  options: PlayedCardDefinitionOptions = {},
): CardDefinition[] => {
  const ids = options.asType
    ? collectCardsAs(player, options.asType)
    : [...new Set([
      ...player.improvements,
      ...player.minorPlayed,
      ...player.occupationPlayed,
    ])]
  return ids.flatMap((id) => {
    const def = getCardDefinitionById(id)
    return def ? [def] : []
  })
}

export const collectCardDefinitionsAs = (
  player: PlayerState,
  asType: CardType,
): CardDefinition[] =>
  getPlayedCardDefinitions(player, { asType })

export const playerHasCardCapability = (
  player: PlayerState,
  capability: CardCapability,
  options: PlayedCardDefinitionOptions = {},
): boolean =>
  getPlayedCardDefinitions(player, options).some((def) => def[capability] === true)

export const isFireplaceIdentityCard = (cardId: string): boolean => {
  if (getMajorCard(cardId)?.fireplaceIdentity) return true
  if (getRegisteredMinorImprovement(cardId)?.fireplaceIdentity) return true
  return false
}

export const isCookingHearthIdentityCard = (cardId: string): boolean => {
  if (getMajorCard(cardId)?.cookingHearthIdentity) return true
  if (getRegisteredMinorImprovement(cardId)?.cookingHearthIdentity) return true
  return false
}

const WORKSHOP_CAPABILITIES = ['joineryIdentity', 'potteryIdentity', 'basketmakerIdentity'] as const

export const occupationStandsInForMajor = (cardId: string, majorIds: readonly string[]): boolean => {
  const occupation = getRegisteredOccupation(cardId)
  if (!occupation?.alsoCountsAs?.includes('major')) return false
  return WORKSHOP_CAPABILITIES.some(capability =>
    occupation[capability] === true && majorIds.some(id => getMajorCard(id)?.[capability] === true))
}

export const playerCanBuildPalisades = (builder: PlayerState, farmOwner: PlayerState): boolean =>
  getPlayedCardDefinitions(builder).some(card => card.enablesPalisades === true
    && (card.palisadeTargetFarmPolicy !== 'own' || builder.id === farmOwner.id))

export const getPrintedImprovementVp = (cardId: string): number => {
  const vp = isMajorCardId(cardId) ? getMajorCard(cardId)?.vp : getRegisteredMinorImprovement(cardId)?.vp
  return typeof vp === 'number' && Number.isFinite(vp) ? vp : 0
}

export const countOccupations = (player: PlayerState) =>
  player.occupationPlayed.length + (player.extraOccupationsFromCards?.length ?? 0)
