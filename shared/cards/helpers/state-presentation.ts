import type { CardPresentationDeclaration, CardStatePresentation } from '../../contract/card-state'
import type { CropStack, PlayerState } from '../../contract/types'
import { readCardResourceStats } from './card-state'
import { isFieldCrop } from '../../contract/field-crops'
import { readPublicCardMarkers } from './public-card-markers'

const cropStack = (kind: unknown, remaining: unknown): CropStack | null =>
  isFieldCrop(kind)
    && typeof remaining === 'number' && Number.isFinite(remaining) && remaining > 0
    ? { kind, remaining } : null

export const projectDeclaredCardState = (
  player: Readonly<PlayerState>,
  cardId: string,
  declaration: CardPresentationDeclaration = {},
): CardStatePresentation => {
  const state = player.cardStates?.[cardId]
  if (!state) return {}
  const data = state.extraData ?? {}
  const facts: CardStatePresentation = {}
  if (typeof state.infobox === 'string') facts.infobox = state.infobox
  else if (state.infoboxParts) facts.infoboxParts = structuredClone(state.infoboxParts)
  const stats = readCardResourceStats(player, cardId)
  if (stats) facts.resourceStats = stats
  if (declaration.counters) {
    facts.counters = Object.fromEntries(declaration.counters.flatMap((key) => {
      const value = state.counters?.[key]
      return typeof value === 'number' && Number.isFinite(value) && value > 0 ? [[key, value]] : []
    }))
  }
  if (declaration.stack) facts.stack = state.stack ? [...state.stack] : []
  if (declaration.heldWorker && typeof data.heldWorkerId === 'string') facts.heldWorkerId = data.heldWorkerId
  if (declaration.reservedActionSpaces && Array.isArray(data.reservedActionSpaces)) {
    facts.reservedActionSpaces = data.reservedActionSpaces.filter((id): id is string => typeof id === 'string')
  }
  if (declaration.actionSpaceAttachments && Array.isArray(data.actionSpaceAttachments)) {
    facts.actionSpaceAttachments = structuredClone(data.actionSpaceAttachments) as CardStatePresentation['actionSpaceAttachments']
  }
  if (declaration.boardMarkers && Array.isArray(data.boardMarkers)) {
    facts.boardMarkers = structuredClone(data.boardMarkers) as CardStatePresentation['boardMarkers']
  }
  if (declaration.farmTerrainMarkers && Array.isArray(data.farmTerrainMarkers)) {
    facts.farmTerrainMarkers = structuredClone(data.farmTerrainMarkers) as CardStatePresentation['farmTerrainMarkers']
  }
  if (declaration.publicCardMarkers) facts.publicCardMarkers = structuredClone(readPublicCardMarkers(player, cardId))
  if (declaration.farmyardFields && Array.isArray(data.farmyardFields)) {
    facts.farmyardCrops = data.farmyardFields.flatMap((entry) => {
      const field = entry as { row?: unknown; col?: unknown; stacks?: unknown; food?: unknown }
      const stacks = Array.isArray(field?.stacks)
        ? field.stacks.flatMap((stack) => cropStack((stack as { kind?: unknown })?.kind, (stack as { remaining?: unknown })?.remaining) ?? [])
        : []
      return Number.isInteger(field?.row) && Number.isInteger(field?.col) && stacks.length > 0
        ? [{ row: field.row as number, col: field.col as number, stacks,
          ...(typeof field.food === 'number' ? { food: field.food } : {}) }] : []
    })
  }
  if (declaration.cardFields) {
    const layers: NonNullable<CardStatePresentation['cropLayers']> = []
    if (Array.isArray(data.cardFieldStacks)) {
      data.cardFieldStacks.forEach((entry, slotIndex) => {
        if (!entry || typeof entry !== 'object') return
        const slot = entry as { crop?: unknown; remaining?: unknown; below?: unknown[] }
        const values = [...(Array.isArray(slot.below) ? slot.below : []), slot]
        values.forEach((value, index) => {
          if (!value || typeof value !== 'object') return
          const layer = value as { crop?: unknown; remaining?: unknown }
          const stack = cropStack(layer.crop, layer.remaining)
          if (stack) layers.push({ stack, slotIndex, top: index === values.length - 1 })
        })
      })
    } else if (Array.isArray(data.stacks)) {
      for (const entry of data.stacks) {
        if (!entry || typeof entry !== 'object') continue
        const value = entry as { kind?: unknown; remaining?: unknown }
        const stack = cropStack(value.kind, value.remaining)
        if (stack) layers.push({ stack })
      }
    } else if (data.cardCrop && typeof data.cardCrop === 'object') {
      const value = data.cardCrop as { crop?: unknown; remaining?: unknown }
      const stack = cropStack(value.crop, value.remaining)
      if (stack) layers.push({ stack })
    }
    facts.cropLayers = layers
  }
  return facts
}
