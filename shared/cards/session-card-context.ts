import type { CardEffect } from './card-effects.ts'
import type { CardListenerRegistration } from './card-listeners.ts'
import { snapshotCardListener } from './listener-contract'
import type { CardDefinition } from '../contract/cards'
import type { CostModifier } from '../contract/types.ts'

export type CustomCardData = {
  cardType: 'minor' | 'occupation'
  cardJson: CardDefinition & {
    modifier?: CostModifier
    modifiers?: CostModifier[]
  }
  effectCode?: string | null
  artUrl?: string | null
}

const displayOnlyCardJson = (cardJson: CustomCardData['cardJson']): CardDefinition => {
  const {
    modifier: _modifier,
    modifiers: _modifiers,
    _code: _code,
    _compiled: _compiled,
    ...display
  } = cardJson as CustomCardData['cardJson'] & {
    _code?: unknown
    _compiled?: unknown
  }
  return display
}

export class SessionCardContext {
  readonly customEffects = new Map<string, CardEffect>()
  private readonly listenerEntries: CardListenerRegistration[] = []
  get customListeners(): CardListenerRegistration[] { return [...this.listenerEntries] }
  readonly customMinors = new Map<string, CardDefinition>()
  readonly customOccupations = new Map<string, CardDefinition>()
  readonly customArtUrls = new Map<string, string>()
  private readonly warnings: string[]

  constructor(warnings: string[] = []) {
    this.warnings = warnings
  }

  fork(warnings: string[]): SessionCardContext {
    const copy = new SessionCardContext(warnings)
    for (const [id, effect] of this.customEffects) copy.customEffects.set(id, effect)
    copy.listenerEntries.push(...this.listenerEntries)
    for (const [id, card] of this.customMinors) copy.customMinors.set(id, structuredClone(card))
    for (const [id, card] of this.customOccupations) copy.customOccupations.set(id, structuredClone(card))
    for (const [id, url] of this.customArtUrls) copy.customArtUrls.set(id, url)
    return copy
  }

  reportWarning(warning: string): void {
    if (!this.warnings.includes(warning)) this.warnings.push(warning)
  }

  registerEffect(effect: CardEffect): void {
    this.customEffects.set(effect.id, effect)
  }

  registerListener(reg: CardListenerRegistration): void {
    this.listenerEntries.push(snapshotCardListener(reg))
  }

  registerCard(data: CustomCardData): void {
    const { cardType, cardJson, artUrl } = data
    const card = displayOnlyCardJson(cardJson)

    if (cardType === 'minor') {
      this.customMinors.set(cardJson.id, card)
    } else {
      this.customOccupations.set(cardJson.id, card)
    }

    if (artUrl) {
      this.customArtUrls.set(cardJson.id, artUrl)
    }
  }

  getCustomMinor(id: string): CardDefinition | null {
    return this.customMinors.get(id) ?? null
  }

  getCustomOccupation(id: string): CardDefinition | null {
    return this.customOccupations.get(id) ?? null
  }

  getCustomMinorIds(): string[] {
    return Array.from(this.customMinors.keys())
  }

  getCustomOccupationIds(): string[] {
    return Array.from(this.customOccupations.keys())
  }

  dispose(): void {
    this.customEffects.clear()
    this.listenerEntries.length = 0
    this.customMinors.clear()
    this.customOccupations.clear()
    this.customArtUrls.clear()
    this.warnings.length = 0
  }
}

let currentSessionContext: SessionCardContext | null = null

export function withSessionContext<T>(ctx: SessionCardContext | null, fn: () => T): T {
  const prev = currentSessionContext
  currentSessionContext = ctx
  try {
    return fn()
  } finally {
    currentSessionContext = prev
  }
}

export function getCurrentSessionContext(): SessionCardContext | null {
  return currentSessionContext
}
