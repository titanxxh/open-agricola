import { getActiveCardRegistry, requireActiveCardRegistry } from './active-registry.ts'
import type { CardRegistry } from './registry.ts'
import { getCurrentSessionContext, type CustomCardData } from './session-card-context.ts'
import type { CardDefinition } from '../contract/cards'
import type { CostModifier } from '../contract/types'

export type { CustomCardData } from './session-card-context.ts'

type RegisterCustomCardOptions = {
  allowGlobal?: boolean
}

const customMinorImprovements = new Map<string, CardDefinition>()
const customOccupations = new Map<string, CardDefinition>()
const isCustomCardId = (id: string): boolean => id.startsWith('CUSTOM_')

type LegacyCardJson = CardDefinition & {
  modifier?: CostModifier
  modifiers?: CostModifier[]
}

const displayOnlyCardJson = (cardJson: LegacyCardJson): CardDefinition => {
  const { modifier: _modifier, modifiers: _modifiers, ...display } = cardJson
  return display
}

export function clearCustomCardRuntimeFromRegistry(registry: CardRegistry): void {
  for (const id of registry.snapshot().cardIds) {
    if (isCustomCardId(id)) registry.unload(id)
  }
  registry.removeEffectsWhere(isCustomCardId)
  registry.removeListenersWhere((reg) =>
    isCustomCardId(reg.id) || (reg.cardIds ?? []).some(isCustomCardId),
  )
}

export function registerCustomCard(
  data: CustomCardData,
  options: RegisterCustomCardOptions = {},
): void {
  const { id, modifier, modifiers } = data.cardJson
  const allMods = [...(modifiers ?? []), ...(modifier ? [modifier] : [])]
  if (allMods.length > 0) {
    requireActiveCardRegistry('registerCustomCard').setModifiersForCard(id, allMods)
  }

  const sessionCtx = getCurrentSessionContext()
  if (sessionCtx) {
    sessionCtx.registerCard(data)
    return
  }

  if (!options.allowGlobal) {
    console.warn(
      `[custom-registry] registering ${data.cardJson.id} without an active session context; ` +
      'this should be limited to explicit global/frontend paths',
    )
  }

  const { cardType, cardJson } = data
  const card = displayOnlyCardJson(cardJson as LegacyCardJson)

  if (cardType === 'minor') {
    customMinorImprovements.set(cardJson.id, card)
  } else {
    customOccupations.set(cardJson.id, card)
  }
}

export function getCustomMinorImprovement(id: string): CardDefinition | null {
  const sessionCtx = getCurrentSessionContext()
  if (sessionCtx) {
    const custom = sessionCtx.getCustomMinor(id)
    if (custom) return custom
  }
  return customMinorImprovements.get(id) ?? null
}

export function getCustomOccupation(id: string): CardDefinition | null {
  const sessionCtx = getCurrentSessionContext()
  if (sessionCtx) {
    const custom = sessionCtx.getCustomOccupation(id)
    if (custom) return custom
  }
  return customOccupations.get(id) ?? null
}

export function clearCustomCards(): void {
  customMinorImprovements.clear()
  customOccupations.clear()
  const active = getActiveCardRegistry()
  if (active) {
    clearCustomCardRuntimeFromRegistry(active)
  }
}

export function getCustomMinorImprovementIds(): string[] {
  const sessionCtx = getCurrentSessionContext()
  if (sessionCtx) {
    return sessionCtx.getCustomMinorIds()
  }
  return Array.from(customMinorImprovements.keys())
}

export function getCustomOccupationIds(): string[] {
  const sessionCtx = getCurrentSessionContext()
  if (sessionCtx) {
    return sessionCtx.getCustomOccupationIds()
  }
  return Array.from(customOccupations.keys())
}
