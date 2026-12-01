import { describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { PlayerState, Resource } from '../../shared/contract/types'
import { setupMoorAudit } from './_helpers/moor-rules-audit'

type Cost = Partial<Resource>

/**
 * Costs printed on the 2018 revised Farmers of the Moor cards (#2068), checked against the
 * Japanese AgricolaDB revised entries. `M073_StockBreedingPrize` needs a full farmyard and is
 * covered in `moor-phase-rules-audit-session.test.ts`.
 */
const CASES: { card: string; cost: Cost; oldCost: Cost; round?: number; prepare?: (player: PlayerState) => void }[] = [
  { card: 'M024_BasicSupplies', cost: { vegetable: 1 }, oldCost: { wood: 1 } },
  { card: 'M043_WildFields', cost: { food: 2 }, oldCost: { vegetable: 2 },
    prepare: player => { player.fields = [{ row: 0, col: 2, stacks: [] }, { row: 0, col: 3, stacks: [] }] } },
  { card: 'M047_BogForest', cost: { food: 1 }, oldCost: { vegetable: 1 },
    prepare: player => { player.improvements = ['Major_Well', 'Major_ClayOven', 'Major_StoneOven'] } },
  { card: 'M049_SurveyorsMap', cost: { food: 2 }, oldCost: { vegetable: 2 }, round: 2 },
  { card: 'M052_WeddingCoach', cost: { wood: 2, vegetable: 1 }, oldCost: { wood: 2, food: 1 },
    prepare: player => { player.resources.horse = 4 } },
  { card: 'M059_NaturesFertilizer', cost: { food: 2 }, oldCost: { vegetable: 2, boar: 1 },
    prepare: player => { player.improvements = ['Major_Well'] } },
  { card: 'M069_LeatherSaddle', cost: { food: 1 }, oldCost: { vegetable: 1 },
    prepare: player => { player.resources.horse = 2 } },
  { card: 'M077_DryingField', cost: { food: 2 }, oldCost: { vegetable: 2 } },
  { card: 'M091_RoutineWork', cost: { food: 1 }, oldCost: { vegetable: 1 } },
  { card: 'M102_SavingsDeposit', cost: { food: 2 }, oldCost: { vegetable: 2 } },
  { card: 'M108_GrainDistillery', cost: { stone: 2, grain: 1 }, oldCost: { stone: 2, sheep: 1 } },
  { card: 'M112_PeatAshFertilizer', cost: { food: 1 }, oldCost: { vegetable: 1 } },
  { card: 'M115_OakBark', cost: { food: 1 }, oldCost: { vegetable: 1 },
    prepare: player => { player.improvements = ['Major_Well', 'Major_ClayOven'] } },
  { card: 'M116_MoorBirchTrees', cost: { food: 2 }, oldCost: { vegetable: 2 },
    prepare: player => { player.rooms = 3; player.roomTiles.push({ row: 0, col: 0 }) } },
  { card: 'M119_AlderSwamp', cost: { food: 2 }, oldCost: { vegetable: 2 },
    prepare: player => { player.improvements = ['Major_Well', 'Major_ClayOven'] } },
  { card: 'M123_StoneQuarry', cost: { food: 3 }, oldCost: { vegetable: 3 } },
  { card: 'M130_Nosebag', cost: { food: 1 }, oldCost: { vegetable: 1 },
    prepare: player => { player.improvements = ['Major_Well'] } },
]

const ZERO: Resource = {
  wood: 0, clay: 0, reed: 0, stone: 0, food: 0, grain: 0, vegetable: 0,
  sheep: 0, boar: 0, cattle: 0, begging: 0, fuel: 0, horse: 0,
}

const holding = ({ card, round, prepare }: (typeof CASES)[number], goods: Cost): GameSession => {
  const session = setupMoorAudit(2, round)
  const player = session.state.players[0]!
  player.resources = { ...ZERO, ...goods }
  prepare?.(player)
  player.resources = { ...player.resources, ...goods }
  player.minorHand = [card]
  session.loadState(session.state)
  return session
}

describe('Farmers of the Moor minors cost what the revised card prints (#2068)', () => {
  it.each(CASES)('$card can be played with its printed cost', (entry) => {
    const session = holding(entry, entry.cost)
    let response = session.takeAction(0, 'major-improvement')
    expect(response.ok, response.error).toBe(true)
    // A sole affordable purchase resolves without a menu.
    if (response.interaction.stateId === 'wait' && response.interaction.request.options?.some(option => option.value === entry.card)) {
      response = session.resolveChoice(0, entry.card)
    }
    if (response.interaction.stateId === 'wait' && response.interaction.promptKey === 'prompt.selectPayment') {
      response = session.resolveChoice(0, response.interaction.request.options!.find(option => option.value !== 'cancel')!.value)
    }
    expect(response.ok, response.error).toBe(true)
    // The player held exactly the printed cost, and no card here gives those goods back on play.
    const player = response.state.players[0]!
    expect(player.minorHand).not.toContain(entry.card)
    for (const resource of Object.keys(entry.cost) as (keyof Resource)[]) expect(player.resources[resource]).toBe(0)
  })

  it.each(CASES)('$card cannot be played with only its old cost', (entry) => {
    const session = holding(entry, entry.oldCost)
    const response = session.takeAction(0, 'major-improvement')
    const offered = response.ok && response.interaction.stateId === 'wait'
      && (response.interaction.request.options ?? []).some(option => option.value === entry.card)
    expect(offered).toBe(false)
    expect(session.state.players[0]!.minorHand).toEqual([entry.card])
  })
})
