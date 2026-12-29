import { harvestRounds } from '../../../shared/contract/state-constants'
import { t, type Locale } from '../../../shared/i18n'
import type { ClientGameState } from '../../services/rehydrate'

export type HarvestNeeds = {
  currentRound: number
  beforeFeeding: boolean
  requirements: ClientGameState['players'][number]['harvestRequirements']
}

export const isBeforeHarvestFeeding = (
  { round, roundPhase, completedFeedingPhases }: Pick<ClientGameState, 'round' | 'roundPhase' | 'completedFeedingPhases'>,
): boolean => roundPhase === 'harvest'
  ? completedFeedingPhases <= harvestRounds.indexOf(round)
  : roundPhase === 'work' || roundPhase === 'returning-home' || roundPhase === 'field'

const harvestCountdown = (locale: Locale, remaining: number): string => {
  if (remaining === 0) return t(locale, 'ui.harvestThisRound')
  return remaining === 1 ? t(locale, 'ui.harvestInOneRound') : t(locale, 'ui.harvestInRounds', { remaining })
}

export const harvestNeedLabel = (
  locale: Locale, resource: 'food' | 'fuel', held: number, { currentRound, requirements }: HarvestNeeds,
): string => {
  const amount = `${t(locale, `resources.${resource}`)}: ${held}`
  const required = requirements?.[resource]
  if (!requirements || typeof required !== 'number') return amount
  const need = t(locale, resource === 'food' ? 'ui.harvestRequirementsFood' : 'ui.harvestRequirementsFuel', { count: required })
  return `${amount} · ${need} · ${harvestCountdown(locale, requirements.round - currentRound)}`
}
