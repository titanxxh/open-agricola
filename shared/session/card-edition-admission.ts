import {
  CLASSIC_EDITION_ENABLED,
  formatCardPoolShortfall,
  type ClassicAdmissionErrorCode,
  type ClassicPoolShortfall,
  type RevisedPoolShortfall,
} from '../contract/card-edition'
import { normalizeClassicDeckIds } from '../cards/classic-catalog'
import { getClassicDealShortfall } from './classic-deal-pool'
import { getRevisedDealShortfall } from './revised-deal-pool'
import type { InitialStateOptions } from './state-constants'

export type CardEditionChoice =
  | { cardEdition?: never; classicDeckIds?: never }
  | { cardEdition: 'classic'; classicDeckIds: string[] }

export type CardEditionAdmissionRejection =
  | { code: Exclude<ClassicAdmissionErrorCode, 'classic_pool_insufficient'>; error: string }
  | { code: 'classic_pool_insufficient'; error: string; shortfall: ClassicPoolShortfall }
  | { code: 'revised_pool_insufficient'; error: string; shortfall: RevisedPoolShortfall }

export class CardEditionAdmissionError extends Error {
  readonly rejection: CardEditionAdmissionRejection

  constructor(rejection: CardEditionAdmissionRejection) {
    super(rejection.error)
    this.name = 'CardEditionAdmissionError'
    this.rejection = rejection
  }
}

export const parseCardEditionChoice = (raw: Record<string, unknown>): CardEditionChoice => {
  if (raw.cardEdition === undefined || raw.cardEdition === null || raw.cardEdition === 'revised') return {}
  if (raw.cardEdition !== 'classic') throw new Error(`invalid cardEdition: ${String(raw.cardEdition)}`)
  return { cardEdition: 'classic', classicDeckIds: normalizeClassicDeckIds(raw.classicDeckIds) }
}

const EXCLUSIVE_OPTIONS: ReadonlyArray<readonly [(options: InitialStateOptions) => boolean, string]> = [
  [options => options.enableFarmersOfTheMoor === true, 'Farmers of the Moor'],
  [options => options.enableIrrigation === true, 'Irrigation'],
  [options => options.enableCommunityDeck === true, 'the community deck'],
  [options => options.enableParentCards === true, 'Parent Cards'],
  [options => options.enableThroughTheSeasons === true, 'Through the Seasons'],
  [options => Math.floor(options.playerCount ?? 2) <= 1, 'a solo game'],
]

export const classicSetupRejection = (
  options: InitialStateOptions,
  classicEditionEnabled: boolean,
): Exclude<CardEditionAdmissionRejection, { shortfall: unknown }> | null => {
  if (options.cardEdition !== 'classic') return null
  if (!classicEditionEnabled) {
    return { code: 'classic_edition_disabled', error: 'Classic card games are not available' }
  }
  const excluded = EXCLUSIVE_OPTIONS.find(([enabled]) => enabled(options))
  if (excluded) {
    return { code: 'classic_edition_incompatible', error: `Classic cards cannot be combined with ${excluded[1]}` }
  }
  return null
}

export const cardEditionAdmissionRejection = (
  options: InitialStateOptions,
  classicEditionEnabled: boolean = CLASSIC_EDITION_ENABLED,
): CardEditionAdmissionRejection | null => {
  const setupRejection = classicSetupRejection(options, classicEditionEnabled)
  if (setupRejection) return setupRejection
  const classicShortfall = getClassicDealShortfall(options)
  if (classicShortfall) return { code: classicShortfall.code, error: formatCardPoolShortfall(classicShortfall), shortfall: classicShortfall }
  const revisedShortfall = getRevisedDealShortfall(options)
  return revisedShortfall ? { code: revisedShortfall.code, error: formatCardPoolShortfall(revisedShortfall), shortfall: revisedShortfall } : null
}
