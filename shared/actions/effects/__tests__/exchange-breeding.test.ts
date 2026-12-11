import { installOfficialCardRegistry } from '../../../cards/__tests__/card-environment'

installOfficialCardRegistry()

import { describe, expect, it } from 'vitest'
import '../../../cards/register-all'
import { createInitialState } from '../../../session/state-bootstrap'
import { anytimeExchangeAction, canAffordTrade, getFeedExchangeCatalog, getMaxTradeTimes } from '../exchange'
import type { GameState, PlayerState, Trade } from '../../../contract/types'
import { BASE_ANIMAL_KEYS, type AnimalKey } from '../../../contract/animals'
import type { DraftGameEvent } from '../../../contract/events'

const bredOne = (state: GameState, player: PlayerState, animal: AnimalKey) => {
  state.roundPhase = 'breeding'
  state.harvestBreedSummary = { [player.id]: { resources: { [animal]: 1 }, animalTypes: 1, animalCount: 1 } }
  state.harvestBirths = { [player.id]: { parents: { [animal]: 2 }, newborns: { [animal]: 1 } } }
}

describe('breeding exchange rule applies to direct and query paths', () => {
  it.each(['sheep', 'boar', 'cattle', 'horse'] as const)('rejects direct %s cooking consistently without mutation', animal => {
    const state = createInitialState(1158, { playerCount: 2, enableFarmersOfTheMoor: animal === 'horse' })
    const player = state.players[0]!
    bredOne(state, player, animal)
    player.resources[animal] = 3
    const trade: Trade = { from: { [animal]: 1 }, to: { food: 2 } }
    const events: DraftGameEvent[] = []
    const context = { state, player, space: state.actionSpaces[0]!, actionContext: { directTrade: trade },
      eventSink: { emit: (event: DraftGameEvent) => { events.push(event) }, emitMany: (batch: DraftGameEvent[]) => { events.push(...batch) } },
    }
    const before = { ...player.resources }
    expect(canAffordTrade(player, trade, 1, state)).toBe(false)
    expect(getMaxTradeTimes(player, trade, state)).toBe(0)
    expect(anytimeExchangeAction.previewEffect?.(context)).toEqual({ kind: 'exchangeCatalog', choices: [] })
    expect(anytimeExchangeAction.canBeExecutedByPlayer(state, player, { actionContext: context.actionContext })).toBe(false)
    expect(anytimeExchangeAction.execute(context)).toEqual({ type: 'fail', errorKey: 'log.actionNoExchange' })
    expect(player.resources).toEqual(before)
    expect(events).toEqual([])
    player.resources[animal] = 4
    expect(canAffordTrade(player, trade, 1, state)).toBe(true)
    expect(canAffordTrade(player, trade, 2, state)).toBe(false)
    expect(getMaxTradeTimes(player, trade, state)).toBe(1)
  })

  it('removes protected sheep cooking from the feed catalog while preserving stable recipe identities', () => {
    const state = createInitialState(1158, { playerCount: 2 })
    const player = state.players[0]!
    player.improvements = ['Major_Fireplace1']
    player.resources.sheep = 3
    player.resources.vegetable = 1
    const before = getFeedExchangeCatalog(player, state)
    const vegetable = before.find(entry => entry.sourceId === 'Major_Fireplace1' && entry.from.vegetable === 1)
    expect(vegetable).toBeDefined()
    bredOne(state, player, 'sheep')
    const catalog = getFeedExchangeCatalog(player, state)
    expect(catalog.some(entry => (entry.to.food ?? 0) > 0 && (entry.from.sheep ?? 0) > 0)).toBe(false)
    expect(catalog.some(entry => (entry.to.food ?? 0) > 0 && BASE_ANIMAL_KEYS.some(animal => animal !== 'sheep' && (entry.from[animal] ?? 0) > 0))).toBe(true)
    expect(catalog.find(entry => entry.sourceId === 'Major_Fireplace1' && entry.from.vegetable === 1)).toEqual(vegetable)
    state.roundPhase = 'feeding'
    expect(getFeedExchangeCatalog(player, state)).toEqual(before)
  })

  it('blocks mixed animal-to-food recipes but permits animal-to-resource and crop-to-food recipes', () => {
    const state = createInitialState(1158, { playerCount: 2 })
    const player = state.players[0]!
    bredOne(state, player, 'sheep')
    Object.assign(player.resources, { sheep: 3, grain: 2, cattle: 1 })
    expect(canAffordTrade(player, { from: { sheep: 1, grain: 1 }, to: { food: 1, stone: 1 } }, 1, state)).toBe(false)
    expect(canAffordTrade(player, { from: { sheep: 1 }, to: { stone: 1 } }, 1, state)).toBe(true)
    expect(canAffordTrade(player, { from: { grain: 1 }, to: { food: 1 } }, 1, state)).toBe(true)
    expect(canAffordTrade(player, { from: { cattle: 1 }, to: { food: 3 } }, 1, state)).toBe(true)
  })

  it('keeps the blanket prohibition for a retained breeding state without recorded parents', () => {
    const state = createInitialState(1158, { playerCount: 2 })
    const player = state.players[0]!
    bredOne(state, player, 'sheep')
    state.harvestBirths![player.id]!.cookingClosed = true
    Object.assign(player.resources, { sheep: 5, cattle: 1 })
    expect(canAffordTrade(player, { from: { sheep: 1 }, to: { food: 2 } }, 1, state)).toBe(false)
    expect(canAffordTrade(player, { from: { cattle: 1 }, to: { food: 3 } }, 1, state)).toBe(false)
  })
})
