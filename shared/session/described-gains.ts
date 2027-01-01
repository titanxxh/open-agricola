import type { ChoiceDescriptionPreview, ChoiceEffectPreview, Resource } from '../contract/types'
import { mergeResources } from '../utils/resources.ts'

const effectGains = (effect: ChoiceEffectPreview | undefined): Partial<Resource> => {
  if (effect?.kind === 'resourceExchange') return effect.resourcesGained ?? {}
  if (effect?.kind === 'resourceSale') return effect.supplyReward
  if (effect?.kind === 'resourceMovement' && effect.to.kind === 'player') return effect.resources
  return {}
}

export const describedGains = (description: ChoiceDescriptionPreview | undefined): Partial<Resource> => {
  if (description?.kind === 'group') return description.parts.map(describedGains).reduce(mergeResources, {})
  if (description?.kind === 'conditional') return describedGains(description.body)
  return effectGains(description?.effectPreview)
}
