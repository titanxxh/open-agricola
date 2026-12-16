import type { BonusScoreLevel, BonusScoringContext } from '../card-effects'
import type { PlayerState } from '../../contract/types'

export const workshopBonusLevels = (
  player: PlayerState,
  context: BonusScoringContext,
  material: 'wood' | 'clay' | 'reed',
  thresholds: readonly number[],
): BonusScoreLevel[] => {
  const available = player.resources[material] + (context.workshopMaterials?.[material] ?? 0)
  return [
    { cost: {}, score: 0 },
    ...thresholds.flatMap((amount, index): BonusScoreLevel[] => available >= amount
      ? [{ cost: { [material]: amount }, score: index + 1, useWorkshopMaterials: true }]
      : []),
  ]
}
