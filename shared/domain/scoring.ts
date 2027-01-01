import {
  getCardFarmerScoreAdjustment,
  getCardHeldAnimals,
  getCardNegativeScoreCategories,
  getHeldCropCount,
  getScoringAnimalCounts,
  getCardUnusedSpaceReduction,
  getWorkshopScoringMaterials,
} from '../cards/card-rule-contributions'
import { getFencedStableCount } from './pasture'
import type { GameState, PlayerState, Resource, ScoreCategoryKey } from '../contract/types.ts'
import { isCrop } from '../contract/field-crops'
import { getFarmyardTileCount } from '../domain/farm.ts'
import { getLogicalFields } from '../cards/helpers/card-field.ts'
import { getUsedFarmyardTileKeys } from './farmyard-usage.ts'
import { getMajorCard } from '../cards/major/index.ts'
import {
  getRegisteredMinorImprovement,
  getRegisteredOccupation,
} from '../cards/registry-display'
import { isMajorCardId } from '../cards/helpers/card-type.ts'
import { getAnimalScoreAdjustment, getCardEffect } from '../cards/card-effects.ts'
import type {
  BonusScoreLevel,
  BonusScoringContext,
  BonusScoreHandler,
  CostedBonusHandler,
} from '../cards/card-effects.ts'
import { familySize } from '../domain/player.ts'
import {
  getSelectedScoringReserveBonuses,
  subtractScoringReserve,
  sumSelectedScoringReserve,
} from './scoring-reserve.ts'
import { getParentCardDefinition } from '../parents'
import { readAllPublicCardMarkers } from '../cards/helpers/public-card-markers.ts'
import { readAnimalHolderCounts, writeAnimalHolderCounts } from './animal-holder-state.ts'
import { getImprovementPledge } from './pledged-improvement'

export type ScoreEntry =
  | { type: 'quantity'; quantity: number; score: number }
  | {
      type: 'card'
      cardId: string
      cardType: 'major' | 'minor' | 'occupation'
      score: number
      pledgedBy?: string
    }
  | {
      type: 'bonus'
      score: number
      cardId: string
      cardType?: 'major' | 'minor' | 'occupation'
      reserved?: Partial<Resource>
    }
  | { type: 'parentCard'; cardId: string; score: number }
  | {
      type: 'marker'
      markerId: string
      cardId: string
      holderPlayerId: string
      sourcePlayerId?: string
      label: string
      labelKey?: string
      score: number
    }

export type ScoreCategoryResult = {
  key: ScoreCategoryKey
  total: number
  quantity?: number
  entries: ScoreEntry[]
}

export type PlayerScoreSummary = {
  playerId: string
  playerName: string
  categories: ScoreCategoryResult[]
  total: number
}

export type SolverInput = {
  state: GameState
  player: PlayerState
  ctx: BonusScoringContext
  freeHandlers: { cardId: string; handler: BonusScoreHandler }[]
  costedHandlers: { cardId: string; handler: CostedBonusHandler }[]
  negativeScoresExempt?: boolean
}

export type SolverEntry = {
  cardId: string
  score: number
  cost: Partial<Resource>
}

export type SolverResult = {
  entries: SolverEntry[]
  totalScore: number
  totalCost: Partial<Resource>
}

const RESOURCE_KEYS: (keyof Resource)[] = [
  'food',
  'wood',
  'clay',
  'stone',
  'reed',
  'grain',
  'vegetable',
  'sheep',
  'boar',
  'cattle',
  'horse',
  'fuel',
  'fruit',
  'cider',
  'begging',
]

function canAffordResources(
  have: Partial<Resource>,
  need: Partial<Resource>,
): boolean {
  for (const k of RESOURCE_KEYS) {
    if ((have[k] ?? 0) < (need[k] ?? 0)) return false
  }
  return true
}

function addResources(
  a: Partial<Resource>,
  b: Partial<Resource>,
): Partial<Resource> {
  const out: Partial<Resource> = { ...a }
  for (const k of RESOURCE_KEYS) {
    const v = b[k]
    if (v !== undefined && v !== 0) out[k] = (out[k] ?? 0) + v
  }
  return out
}

function subtractResources(
  a: Partial<Resource>,
  b: Partial<Resource>,
): Partial<Resource> {
  const out: Partial<Resource> = { ...a }
  for (const k of RESOURCE_KEYS) {
    const v = b[k]
    if (v !== undefined && v !== 0) out[k] = Math.max(0, (out[k] ?? 0) - v)
  }
  return out
}

export function solveBonusScoring(input: SolverInput): SolverResult {
  const { state, player, ctx, freeHandlers, costedHandlers, negativeScoresExempt } = input
  const counted = (score: number) => (negativeScoresExempt ? Math.max(0, score) : score)
  const playerResourcesSnapshot: Partial<Resource> = { ...player.resources }
  const workshopMaterials = costedHandlers.length ? getWorkshopScoringMaterials(player) : {}
  const costedContext = { ...ctx, workshopMaterials }

  const allLevels: { cardId: string; levels: BonusScoreLevel[] }[] =
    costedHandlers.map(({ cardId, handler }) => {
      let levels: BonusScoreLevel[]
      try {
        levels = handler(state, player, costedContext)
      } catch (err) {
        if (cardId.startsWith('CUSTOM_')) {
          console.warn(
            `[scoring-bonus-solver] custom card ${cardId} threw, skipping:`,
            err,
          )
          levels = [{ cost: {}, score: 0 }]
        } else {
          throw err
        }
      }
      if (levels.length === 0) levels = [{ cost: {}, score: 0 }]
      return { cardId, levels }
    })

  let bestScore = -Infinity
  let bestCostedScore = -Infinity
  let bestCombo: { cardId: string; level: BonusScoreLevel }[] = []
  let bestCost: Partial<Resource> = {}

  function recurse(
    idx: number,
    accCombo: { cardId: string; level: BonusScoreLevel }[],
    accCost: Partial<Resource>,
    remainingWorkshopMaterials: Partial<Resource>,
  ) {
    if (idx === allLevels.length) {
      if (!canAffordResources(playerResourcesSnapshot, accCost)) return
      const remaining = subtractResources(playerResourcesSnapshot, accCost)
      const playerClone = {
        ...player,
        resources: { ...player.resources, ...remaining },
      } as PlayerState
      const costedScore = accCombo.reduce(
        (sum, { level }) => sum + counted(level.score),
        0,
      )
      let freeScore = 0
      for (const { cardId, handler } of freeHandlers) {
        try {
          freeScore += counted(handler(state, playerClone, ctx))
        } catch (err) {
          if (cardId.startsWith('CUSTOM_')) {
            console.warn(
              `[scoring-bonus-solver] custom card ${cardId} threw, skipping:`,
              err,
            )
          } else {
            throw err
          }
        }
      }
      const total = costedScore + freeScore
      if (total > bestScore || (total === bestScore && costedScore > bestCostedScore)) {
        bestScore = total
        bestCostedScore = costedScore
        bestCombo = [...accCombo]
        bestCost = { ...accCost }
      }
      return
    }
    for (const level of allLevels[idx].levels) {
      const supplyCost = level.useWorkshopMaterials
        ? subtractResources(level.cost, remainingWorkshopMaterials)
        : level.cost
      const nextCost = addResources(accCost, supplyCost)
      if (!canAffordResources(playerResourcesSnapshot, nextCost)) continue
      const nextWorkshopMaterials = level.useWorkshopMaterials
        ? subtractResources(remainingWorkshopMaterials, level.cost)
        : remainingWorkshopMaterials
      accCombo.push({ cardId: allLevels[idx].cardId, level })
      recurse(idx + 1, accCombo, nextCost, nextWorkshopMaterials)
      accCombo.pop()
    }
  }
  recurse(0, [], {}, workshopMaterials)

  if (bestScore === -Infinity) {
    bestScore = 0
    bestCombo = []
    bestCost = {}
  }

  for (const k of RESOURCE_KEYS) {
    const c = bestCost[k] ?? 0
    if (c > 0) {
      player.resources[k] = (player.resources[k] ?? 0) - c
    }
  }

  const freeEntries: SolverEntry[] = []
  for (const { cardId, handler } of freeHandlers) {
    let score: number
    try {
      score = handler(state, player, ctx)
    } catch (err) {
      if (cardId.startsWith('CUSTOM_')) {
        console.warn(
          `[scoring-bonus-solver] custom card ${cardId} threw, skipping:`,
          err,
        )
        score = 0
      } else {
        throw err
      }
    }
    if (score !== 0) freeEntries.push({ cardId, score, cost: {} })
  }
  const costedEntries: SolverEntry[] = bestCombo.map(({ cardId, level }) => ({
    cardId,
    score: level.score,
    cost: level.cost,
  }))

  return {
    entries: [...freeEntries, ...costedEntries],
    totalScore: bestScore,
    totalCost: bestCost,
  }
}

const parseQuantityRange = (range: string) => {
  if (range.includes('-')) {
    const [min, max] = range.split('-').map(Number)
    return { min, max }
  }
  if (range.includes('+')) {
    const [min] = range.split('+').map(Number)
    return { min, max: Number.POSITIVE_INFINITY }
  }
  const value = Number(range)
  return { min: value, max: value }
}

const scoreByRanges = (quantity: number, ranges: string[]) => {
  const scores = [-1, 1, 2, 3, 4]
  for (let index = 0; index < ranges.length; index += 1) {
    const { min, max } = parseQuantityRange(ranges[index] ?? '')
    if (quantity >= min && quantity <= max) {
      return scores[index] ?? 0
    }
  }
  return 0
}

const playedCardType = (
  player: PlayerState,
  cardId: string,
): 'major' | 'minor' | 'occupation' | undefined => {
  if (player.improvements.includes(cardId)) {
    return player.improvementTypeOverrides?.[cardId] ?? (isMajorCardId(cardId) ? 'major' : 'minor')
  }
  if (player.minorPlayed.includes(cardId)) return 'minor'
  if (player.occupationPlayed.includes(cardId)) return 'occupation'
}

const improvementCardEntry = (
  player: PlayerState,
  cardId: string,
  cardType: 'major' | 'minor',
  printedVp: number,
): Extract<ScoreEntry, { type: 'card' }> => {
  const pledge = getImprovementPledge(player, cardId)
  return pledge
    ? { type: 'card', cardId, cardType, score: 0, pledgedBy: pledge.sourceCardId }
    : { type: 'card', cardId, cardType, score: printedVp }
}

const exemptNegativeScores = (
  categories: ScoreCategoryResult[],
  kept: ReadonlySet<ScoreCategoryKey> | undefined,
) => {
  if (!kept) return
  for (const category of categories) {
    if (kept.has(category.key) || category.entries.every((entry) => entry.score >= 0)) continue
    category.entries = category.key === 'cardBonusVp'
      ? category.entries.filter((entry) => entry.score >= 0)
      : category.entries.map((entry) => ({ ...entry, score: Math.max(0, entry.score) }))
    category.total = category.entries.reduce((sum, entry) => sum + entry.score, 0)
  }
}

const applyPostScoreAdjustment = (
  categories: ScoreCategoryResult[],
  score: number,
  cardId: string,
  cardType?: 'major' | 'minor' | 'occupation',
) => {
  if (score === 0) return

  const bonusCategory = categories.find((c) => c.key === 'cardBonusVp')
  const entry: Extract<ScoreEntry, { type: 'bonus' }> = {
    type: 'bonus',
    score,
    cardId,
    ...(cardType ? { cardType } : {}),
  }
  if (bonusCategory) {
    bonusCategory.total += score
    bonusCategory.entries.push(entry)
    return
  }

  categories.push({
    key: 'cardBonusVp',
    total: score,
    entries: [entry],
  })
}

const withHeldAnimals = (player: PlayerState): PlayerState => {
  const held = getCardHeldAnimals(player)
  if (held.length === 0) return player
  const resources = { ...player.resources }
  const cardStates = { ...player.cardStates }
  for (const { cardId, animals } of held) {
    const extraData = { ...(cardStates[cardId]?.extraData ?? {}) }
    const stored = readAnimalHolderCounts(extraData)
    for (const [animal, count] of Object.entries(animals) as [keyof typeof stored, number][]) {
      resources[animal] = (resources[animal] ?? 0) + count
      stored[animal] = (stored[animal] ?? 0) + count
    }
    writeAnimalHolderCounts(extraData, stored)
    cardStates[cardId] = { ...cardStates[cardId], extraData }
  }
  return { ...player, resources, cardStates }
}

export const computeScores = (authoritativeState: GameState): PlayerScoreSummary[] => {
  const players = authoritativeState.players.map(withHeldAnimals)
  const state = players.some((player, index) => player !== authoritativeState.players[index])
    ? { ...authoritativeState, players }
    : authoritativeState
  const negativeScoreCategories = new Map(
    state.players.map((player) => [player.id, getCardNegativeScoreCategories(player)] as const),
  )
  const summaries = state.players.map((player) => {
    const keptNegatives = negativeScoreCategories.get(player.id)
    const categories: ScoreCategoryResult[] = []

    const fieldCount = player.fields.length
    const fieldScore = scoreByRanges(fieldCount, ['0-1', '2', '3', '4', '5+'])
    categories.push({
      key: 'fields',
      total: fieldScore,
      quantity: fieldCount,
      entries: [{ type: 'quantity', quantity: fieldCount, score: fieldScore }],
    })

    const pastureCount = player.pastures.length
    const pastureScore = scoreByRanges(pastureCount, ['0', '1', '2', '3', '4+'])
    categories.push({
      key: 'pastures',
      total: pastureScore,
      quantity: pastureCount,
      entries: [
        { type: 'quantity', quantity: pastureCount, score: pastureScore },
      ],
    })

    const cropsInFields = { grain: 0, vegetable: 0, fruit: 0 }
    for (const field of getLogicalFields(player)) {
      for (const stack of field.stacks) {
        if (isCrop(stack.kind)) {
          cropsInFields[stack.kind] += stack.remaining
        }
      }
    }

    const grainCount = player.resources.grain + cropsInFields.grain + getHeldCropCount(player, 'grain')
    const grainScore = scoreByRanges(grainCount, ['0', '1-3', '4-5', '6-7', '8+'])
    categories.push({
      key: 'grains',
      total: grainScore,
      quantity: grainCount,
      entries: [{ type: 'quantity', quantity: grainCount, score: grainScore }],
    })

    const vegetableCount = player.resources.vegetable + cropsInFields.vegetable + getHeldCropCount(player, 'vegetable')
    const vegetableScore = scoreByRanges(
      vegetableCount,
      ['0', '1', '2', '3', '4+'],
    )
    categories.push({
      key: 'vegetables',
      total: vegetableScore,
      quantity: vegetableCount,
      entries: [
        { type: 'quantity', quantity: vegetableCount, score: vegetableScore },
      ],
    })

    const scoringAnimals = getScoringAnimalCounts(player)
    const sheepCount = scoringAnimals.sheep
    const sheepScore = scoreByRanges(sheepCount, ['0', '1-3', '4-5', '6-7', '8+'])
    categories.push({
      key: 'sheeps',
      total: sheepScore,
      quantity: sheepCount,
      entries: [{ type: 'quantity', quantity: sheepCount, score: sheepScore }],
    })

    const boarCount = scoringAnimals.boar
    const boarScore = scoreByRanges(boarCount, ['0', '1-2', '3-4', '5-6', '7+'])
    categories.push({
      key: 'boars',
      total: boarScore,
      quantity: boarCount,
      entries: [{ type: 'quantity', quantity: boarCount, score: boarScore }],
    })

    const cattleCount = scoringAnimals.cattle
    const cattleScore = scoreByRanges(cattleCount, ['0', '1', '2-3', '4-5', '6+'])
    categories.push({
      key: 'cattles',
      total: cattleScore,
      quantity: cattleCount,
      entries: [{ type: 'quantity', quantity: cattleCount, score: cattleScore }],
    })

    if (state.enableFarmersOfTheMoor === true) {
      const horseCount = scoringAnimals.horse
      const countedHorses = state.enableIrrigation === true
        ? Math.min(horseCount, Math.max(sheepCount, boarCount, cattleCount)) : horseCount
      const baseHorseScore = horseCount > 0 ? countedHorses : -1
      const horseScore = baseHorseScore + getAnimalScoreAdjustment(state, player, 'horse', {
        quantity: horseCount,
        baseScore: baseHorseScore,
        categoryKey: 'horses',
      })
      categories.push({
        key: 'horses',
        total: horseScore,
        quantity: horseCount,
        entries: [{ type: 'quantity', quantity: horseCount, score: horseScore }],
      })
    }

    if (state.enableIrrigation === true) {
      const quantities = {
        fruits: [(player.resources.fruit ?? 0) + cropsInFields.fruit, ['0', '1-2', '3-4', '5-6', '7+']],
        fruitTrees: [player.fruitTrees?.length ?? 0, ['0', '1', '2', '3', '4+']],
        canals: [player.canals?.length ?? 0, ['0-2', '3-4', '5-6', '7-8', '9+']],
      } satisfies Partial<Record<ScoreCategoryKey, [number, string[]]>>
      for (const key of ['fruits', 'fruitTrees', 'canals'] as const) {
        const [quantity, ranges] = quantities[key]
        const score = scoreByRanges(quantity, ranges)
        categories.push({ key, total: score, quantity, entries: [{ type: 'quantity', quantity, score }] })
      }
    }

    const usedTiles = getUsedFarmyardTileKeys(player)
    const rawEmptyCount = Math.max(0, getFarmyardTileCount(player) - usedTiles.size)
    const hiddenSpaces = getCardUnusedSpaceReduction(player, rawEmptyCount)
    const emptyCount = Math.max(0, rawEmptyCount - hiddenSpaces)
    const emptyScore = emptyCount === 0 ? 0 : emptyCount * -1
    categories.push({
      key: 'empty',
      total: emptyScore,
      quantity: emptyCount,
      entries: [{ type: 'quantity', quantity: emptyCount, score: emptyScore }],
    })

    const fencedStables = getFencedStableCount(player)
    categories.push({
      key: 'stables',
      total: fencedStables,
      quantity: fencedStables,
      entries: [
        { type: 'quantity', quantity: fencedStables, score: fencedStables },
      ],
    })

    const roomCount = player.roomTiles.length
    const clayRooms = player.houseType === 'clay' ? roomCount : 0
    const stoneRooms = player.houseType === 'stone' ? roomCount : 0
    categories.push({
      key: 'clayRooms',
      total: clayRooms,
      quantity: clayRooms,
      entries: [{ type: 'quantity', quantity: clayRooms, score: clayRooms }],
    })
    categories.push({
      key: 'stoneRooms',
      total: stoneRooms * 2,
      quantity: stoneRooms,
      entries: [
        { type: 'quantity', quantity: stoneRooms, score: stoneRooms * 2 },
      ],
    })

    const playerFamilySize = familySize(player)
    const sickWorkerCount = state.enableFarmersOfTheMoor === true
      ? Math.min(playerFamilySize, new Set(player.sickWorkerIds ?? []).size)
      : 0
    const farmerScore = (playerFamilySize - sickWorkerCount) * 3 + sickWorkerCount + getCardFarmerScoreAdjustment(player)
    categories.push({
      key: 'farmers',
      total: farmerScore,
      quantity: playerFamilySize,
      entries: [
        { type: 'quantity', quantity: playerFamilySize, score: farmerScore },
      ],
    })

    exemptNegativeScores(categories, keptNegatives)
    const bonusCtx: BonusScoringContext = { categories: [...categories] }
    const allCardsForBonus = [
      ...player.improvements,
      ...player.minorPlayed,
      ...player.occupationPlayed,
    ]
    const freeHandlers = allCardsForBonus
      .map((cardId) => ({ cardId, effect: getCardEffect(cardId) }))
      .filter(
        (
          x,
        ): x is {
          cardId: string
          effect: NonNullable<ReturnType<typeof getCardEffect>>
        } => !!x.effect?.computeBonusScore,
      )
      .map(({ cardId, effect }) => ({
        cardId,
        handler: effect.computeBonusScore!,
      }))
    const costedHandlers = allCardsForBonus
      .map((cardId) => ({ cardId, effect: getCardEffect(cardId) }))
      .filter(
        (
          x,
        ): x is {
          cardId: string
          effect: NonNullable<ReturnType<typeof getCardEffect>>
        } => !!x.effect?.computeCostedBonus,
      )
      .map(({ cardId, effect }) => ({
        cardId,
        handler: effect.computeCostedBonus!,
      }))
    const selectedReserveEntries = getSelectedScoringReserveBonuses(player)
    const selectedReserve = sumSelectedScoringReserve(player)
    const selectedReserveIsAffordable = Object.entries(selectedReserve).every(([resource, amount]) =>
      (player.resources[resource as keyof Resource] ?? 0) >= (amount ?? 0),
    )
    const appliedSelectedReserve = selectedReserveIsAffordable ? selectedReserve : {}
    const playerForBonus = {
      ...player,
      resources: subtractScoringReserve(player.resources, appliedSelectedReserve),
    }
    const bonusScoreResult = solveBonusScoring({
      state,
      player: playerForBonus,
      ctx: bonusCtx,
      freeHandlers,
      costedHandlers,
      negativeScoresExempt: !!keptNegatives && !keptNegatives.has('cardBonusVp'),
    })

    const cardEntries: ScoreEntry[] = []
    player.improvements.forEach((cardId) => {
      if (!isMajorCardId(cardId)) return
      const card = getMajorCard(cardId)
      if (!card) return
      cardEntries.push(improvementCardEntry(player, cardId, player.improvementTypeOverrides?.[cardId] ?? 'major', card.vp ?? 0))
    })
    player.minorPlayed.forEach((cardId) => {
      const vp = getRegisteredMinorImprovement(cardId)?.vp ?? 0
      cardEntries.push(improvementCardEntry(player, cardId, 'minor', vp))
    })
    player.occupationPlayed.forEach((cardId) => {
      const vp = getRegisteredOccupation(cardId)?.vp ?? 0
      cardEntries.push({
        type: 'card',
        cardId,
        cardType: 'occupation',
        score: vp,
      })
    })
    const cardsTotal = cardEntries.reduce((sum, entry) => sum + entry.score, 0)
    categories.push({
      key: 'cards',
      total: cardsTotal,
      entries: cardEntries,
    })

    const parentCardEntries: ScoreEntry[] = []
    const selectedMotherCard = player.parentCards?.mother
    const motherCard = selectedMotherCard
      ? getParentCardDefinition(selectedMotherCard)
      : undefined
    if (motherCard?.kind === 'mother' && motherCard.score !== 0) {
      parentCardEntries.push({
        type: 'parentCard',
        cardId: motherCard.id,
        score: motherCard.score,
      })
    }
    const parentCardsTotal = parentCardEntries.reduce((sum, entry) => sum + entry.score, 0)
    if (parentCardEntries.length > 0) {
      categories.push({
        key: 'parentCards',
        total: parentCardsTotal,
        entries: parentCardEntries,
      })
    }

    let cardBonusVp = 0
    const cardBonusEntries: Extract<ScoreEntry, { type: 'bonus' | 'marker' }>[] = []
    for (const { cardId, bonus } of selectedReserveIsAffordable ? selectedReserveEntries : []) {
      const entry: Extract<ScoreEntry, { type: 'bonus' }> = {
        type: 'bonus',
        score: bonus.score,
        cardId,
        reserved: bonus.reserved,
      }
      const cardType = bonus.cardType ?? playedCardType(player, cardId)
      if (cardType) {
        entry.cardType = cardType
      }
      if (bonus.score !== 0) {
        cardBonusVp += bonus.score
        cardBonusEntries.push(entry)
      }
    }
    if (player.cardStates) {
      Object.entries(player.cardStates).forEach(([cardId, cardState]) => {
        if (cardId === '__pendingChoice__') return
        const vp = cardState.counters?.bonusVp ?? 0
        if (vp > 0) {
          const cardType = playedCardType(player, cardId)
          cardBonusVp += vp
          cardBonusEntries.push({
            type: 'bonus',
            score: vp,
            cardId,
            ...(cardType ? { cardType } : {}),
          })
        }
      })
    }
    for (const marker of readAllPublicCardMarkers(player)) {
      const score = marker.score ?? 0
      if (score === 0) continue
      cardBonusVp += score
      cardBonusEntries.push({
        type: 'marker',
        markerId: marker.id,
        score,
        cardId: marker.sourceCardId,
        holderPlayerId: player.id,
        ...(marker.sourcePlayerId ? { sourcePlayerId: marker.sourcePlayerId } : {}),
        label: marker.label,
        ...(marker.labelKey ? { labelKey: marker.labelKey } : {}),
      })
    }

    for (const entry of bonusScoreResult.entries) {
      if (entry.score === 0) continue
      const cardType = playedCardType(player, entry.cardId)
      cardBonusVp += entry.score
      cardBonusEntries.push({
        type: 'bonus',
        score: entry.score,
        cardId: entry.cardId,
        ...(cardType ? { cardType } : {}),
      })
    }

    if (cardBonusVp !== 0 || cardBonusEntries.length > 0) {
      categories.push({
        key: 'cardBonusVp',
        total: cardBonusVp,
        entries: cardBonusEntries,
      })
    }

    const beggingCount = player.resources.begging
    const beggingScore = beggingCount * -3
    categories.push({
      key: 'beggings',
      total: beggingScore,
      quantity: beggingCount,
      entries: [
        { type: 'quantity', quantity: beggingCount, score: beggingScore },
      ],
    })

    exemptNegativeScores(categories, keptNegatives)
    const total = categories.reduce((sum, category) => sum + category.total, 0)
    return {
      playerId: player.id,
      playerName: player.name,
      categories,
      total,
    }
  })

  const summariesByPlayerId = new Map(
    summaries.map((summary) => [summary.playerId, summary] as const),
  )

  state.players.forEach((owner) => {
    const allCards = [
      ...owner.improvements,
      ...owner.minorPlayed,
      ...owner.occupationPlayed,
    ]
    allCards.forEach((cardId) => {
      const effect = getCardEffect(cardId)
      if (!effect?.computeSharedPostScore) return

      const adjustments = effect.computeSharedPostScore(state, owner, summaries)
      adjustments.forEach(({ playerId, score }) => {
        const summary = summariesByPlayerId.get(playerId)
        const kept = negativeScoreCategories.get(playerId)
        if (!summary || (score < 0 && kept && !kept.has('cardBonusVp'))) return
        applyPostScoreAdjustment(
          summary.categories,
          score,
          cardId,
          playedCardType(owner, cardId),
        )
        summary.total += score
      })
    })
  })

  return summaries
}

export const computeSourceCardContribution = (state: GameState, playerId: string, cardId: string): number =>
  computeScores(state).find((score) => score.playerId === playerId)?.categories
    .flatMap((category) => category.entries)
    .filter((entry) => 'cardId' in entry && entry.cardId === cardId)
    .reduce((sum, entry) => sum + entry.score, 0) ?? 0

function computeAll(state: GameState): PlayerScoreSummary[] {
  return computeScores(state)
}

function solveBonus(input: SolverInput): SolverResult {
  return solveBonusScoring(input)
}

function breakdown(state: GameState, idx: number): PlayerScoreSummary {
  const all = computeScores(state)
  const entry = all[idx]
  if (!entry) throw new Error(`Scoring.breakdown: no player at index ${idx}`)
  return entry
}

function totalFor(state: GameState, idx: number): number {
  return breakdown(state, idx).total
}

export const Scoring = {
  computeAll,
  solveBonus,
  breakdown,
  totalFor,
} as const
