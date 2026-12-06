import type { SoloCreationConfiguration, SoloCreationIssue, ResolvedWorkshopSource } from '../../shared/contract/game-creation'

export function resolveSoloWorkshopSources(configuration: SoloCreationConfiguration): {
  resolvedWorkshopSources: ResolvedWorkshopSource[]
  issues: SoloCreationIssue[]
} {
  return {
    resolvedWorkshopSources: [],
    issues: configuration.customCardIds.map(workshopCardId => ({ workshopCardId, reason: 'not-live' as const })),
  }
}
