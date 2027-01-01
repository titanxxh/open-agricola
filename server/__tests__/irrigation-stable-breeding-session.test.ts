import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { AnimalKey } from '../../shared/contract/animals'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { canMoveAnimalsToWater, couldBreedMoreAfterMovingAnimals } from '../../shared/actions/effects/breed'
import { computeAnimalZones } from '../../shared/domain/animal-zones'
import { createIrrigationGame, enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import { forkSession } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const first = (session: GameSession) => session.state.players[0]!
const ok = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  return response
}
type Stable = [row: number, col: number, animal?: AnimalKey, count?: number]
const game = (cards: string[], stables: Stable[], options: InitialStateOptions, configure: (state: GameState, player: PlayerState) => void = () => {}) => {
  const session = createIrrigationGame((state, player) => {
    player.minorPlayed = cards
    player.stableTiles = stables.map(([row, col]) => ({ row, col }))
    player.stableAnimals = Object.fromEntries(stables.flatMap(([row, col, animalType, animalCount = 1]) =>
      animalType ? [[`${row}-${col}`, { animalType, animalCount }]] : []))
    for (const [, , animal, count = 1] of stables) if (animal) player.resources[animal] = (player.resources[animal] ?? 0) + count
    enterHarvestRound(state)
    configure(state, player)
  }, options)
  sessions.push(session)
  return session
}
const pasture = (player: PlayerState, col: number, animalType: AnimalKey | null = null, animalCount = 0) => {
  player.pastures.push({ id: `p${col}`, tiles: [{ row: 0, col }], animalType, animalCount })
  player.fenceSegments.push(...[`H-0-${col}`, `H-1-${col}`, `V-0-${col}`, `V-0-${col + 1}`]
    .map(edge => ({ edge, type: 'fence' as const, source: { kind: 'own' as const, ownerPlayerId: player.id } })))
  if (animalType) player.resources[animalType] = (player.resources[animalType] ?? 0) + animalCount
}
const finishHarvest = (session: GameSession, pick: (values: string[]) => string = values => values[0]!, started = session.performRoundEnd()) => {
  let response = ok(started)
  const asked: string[] = []
  for (let step = 0; step < 20 && response.interaction.stateId === 'wait' && session.state.round === 4; step += 1) {
    const { request, playerIndex } = response.interaction
    asked.push(request.kind)
    if (request.kind === 'feed') response = ok(session.resolveChoice(playerIndex, 'confirm', { selections: [] }))
    else if (request.kind === 'heating') response = ok(session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] }))
    else if (request.kind === 'animal-reorg') response = ok(session.resolveChoice(playerIndex, 'confirm', { zones: request.zones }))
    else if (request.kind === 'choice') response = ok(session.resolveChoice(playerIndex, pick(request.options.map(({ value }) => value))))
    else throw new Error(`unexpected ${request.kind}`)
  }
  return { asked, born: session.state.events.flatMap(event => event.type === 'farm.animalBred' ? [event.animals] : []) }
}

describe.each(irrigationVariants)('W090 Upgraded Stable: %s', (_name, options) => {
  const capacities = (session: GameSession) => session.withCtx(() => computeAnimalZones(first(session), session.state))
    .filter(({ zoneType }) => zoneType === 'stable').map(({ capacity }) => capacity)

  it('positive: stables with water hold 2 animals, others hold 1', () => {
    expect(capacities(game(['W090_UpgradedStable'], [[0, 4], [0, 2]], options))).toEqual([2, 1])
    expect(capacities(game([], [[0, 4], [0, 2]], options))).toEqual([1, 1])
    expect(capacities(game(['W090_UpgradedStable', 'E012_AnimalBedding'], [[0, 4]], options))).toEqual([3])
    expect(capacities(game(['E012_AnimalBedding', 'W090_UpgradedStable'], [[0, 4]], options))).toEqual([3])
  })

  it('positive: a pair in such a stable breeds when the newborn has a place elsewhere', () => {
    const session = game(['W090_UpgradedStable'], [[0, 4, 'sheep', 2]], options)
    expect(finishHarvest(session).born).toEqual([{ sheep: 1 }])
    expect(first(session).resources.sheep).toBe(3)
    expect(first(session).stableAnimals!['0-4']).toMatchObject({ animalType: 'sheep', animalCount: 2 })
  })

  it('negative: the newborn is lost without a place elsewhere', () => {
    const session = game(['W090_UpgradedStable'], [[0, 4, 'sheep', 2]], options, (_state, player) => {
      player.houseAnimals = { '1-0': 'boar' }
      player.resources.boar = 1
    })
    finishHarvest(session)
    expect(first(session).resources).toMatchObject({ sheep: 2, boar: 1 })
  })

  it('negative: a single animal, a dry stable and a player without the card do not breed', () => {
    expect(finishHarvest(game(['W090_UpgradedStable'], [[0, 4, 'sheep', 1]], options)).born).toEqual([])
    expect(finishHarvest(game(['W090_UpgradedStable', 'E012_AnimalBedding'], [[0, 2, 'sheep', 2]], options)).born).toEqual([])
    expect(finishHarvest(game(['E012_AnimalBedding'], [[0, 4, 'sheep', 2]], options)).born).toEqual([])
  })

  it('adds the births of stables and pastures', () => {
    const session = game(['W090_UpgradedStable'], [[2, 4, 'sheep', 2]], options, (_state, player) => { pasture(player, 4, 'sheep', 2); pasture(player, 1) })
    expect(finishHarvest(session).born).toEqual([{ sheep: 2 }])
  })

  it('offers to move animals only while that adds a birth', () => {
    const session = game(['W090_UpgradedStable'], [[0, 4], [0, 2, 'sheep']], options, (_state, player) => {
      player.houseAnimals = { '1-0': 'sheep' }
      player.resources.sheep = 2
    })
    expect(session.withCtx(() => [couldBreedMoreAfterMovingAnimals(session.state, first(session)), canMoveAnimalsToWater(session.state, first(session))])).toEqual([true, true])
    const settled = game(['W090_UpgradedStable'], [[0, 4, 'sheep', 2]], options)
    expect(settled.withCtx(() => couldBreedMoreAfterMovingAnimals(settled.state, first(settled)))).toBe(false)
  })
})

describe.each(irrigationVariants)('W060 Breeding Stable: %s', (_name, options) => {
  const decline = 'ui.interactionDecline'
  const untilChoice = (session: GameSession) => {
    let response = ok(session.performRoundEnd())
    for (let step = 0; step < 8 && response.interaction.stateId === 'wait' && response.interaction.request.kind !== 'choice'; step += 1) {
      const { request, playerIndex } = response.interaction
      response = ok(session.resolveChoice(playerIndex, 'confirm', request.kind === 'heating'
        ? { fuelUsed: request.required, selections: [] }
        : request.kind === 'animal-reorg' ? { zones: request.zones } : { selections: [] }))
    }
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') throw new Error('no choice')
    return response.interaction.request.options
  }

  it.each([['resources.boar', [{ boar: 1 }], 2], [decline, [], 1]] as const)(
    'a single animal in a stable with water may breed: %s', (pick, births, animals) => {
      const session = game(['W060_BreedingStable'], [[0, 4, 'boar']], options)
      const offered = untilChoice(session)
      expect(offered.map(({ labelKey }) => labelKey)).toEqual(['resources.boar', decline])
      const { born } = finishHarvest(session, undefined, session.resolveChoice(0, offered.find(({ labelKey }) => labelKey === pick)!.value))
      expect(born).toEqual(births)
      expect(first(session).resources.boar).toBe(animals)
    })

  it('declining leaves the births of pastures alone, and asks again in the next harvest', () => {
    const session = game(['W060_BreedingStable'], [[1, 4, 'sheep']], options, (_state, player) => pasture(player, 4, 'sheep', 2))
    const offered = untilChoice(session)
    const { born } = finishHarvest(session, undefined, session.resolveChoice(0, offered.find(({ labelKey }) => labelKey === decline)!.value))
    expect(born).toEqual([{ sheep: 1 }])
    enterHarvestRound(session.state, 7)
    session.loadState(session.state)
    expect(untilChoice(session).map(({ labelKey }) => labelKey)).toContain(decline)
  })

  it('positive: the player chooses which animal breeds, also after a saved game is restored', () => {
    const start = (pick: AnimalKey, restore: boolean) => {
      let session = game(['W060_BreedingStable'], [[0, 4, 'sheep'], [2, 4, 'cattle']], options)
      const offered = untilChoice(session)
      expect(offered.map(({ labelKey }) => labelKey).sort()).toEqual(['resources.cattle', 'resources.sheep', decline])
      if (restore) {
        session = forkSession(session)
        sessions.push(session)
      }
      const choice = offered.find(({ labelKey }) => labelKey === `resources.${pick}`)!
      return finishHarvest(session, undefined, session.resolveChoice(0, choice.value)).born
    }
    expect(start('sheep', false)).toEqual([{ sheep: 1 }])
    expect(start('cattle', true)).toEqual([{ cattle: 1 }])
  })

  it('positive: gives one birth however many stables hold that animal, next to the births of pastures', () => {
    const session = game(['W060_BreedingStable'], [[1, 4, 'sheep'], [2, 4, 'sheep']], options, (_state, player) => pasture(player, 4, 'sheep', 2))
    expect(finishHarvest(session).born).toEqual([{ sheep: 2 }])
  })

  it('works beside W090_UpgradedStable without using a parent twice', () => {
    expect(finishHarvest(game(['W060_BreedingStable', 'W090_UpgradedStable'], [[0, 4, 'sheep', 2]], options)).born).toEqual([{ sheep: 1 }])
    expect(finishHarvest(game(['W060_BreedingStable', 'W090_UpgradedStable'], [[0, 4, 'sheep', 2], [2, 4, 'sheep', 1]], options)).born).toEqual([{ sheep: 2 }])
  })

  it('does not ask about an animal whose pair W090_UpgradedStable breeds anyway', () => {
    const session = game(['W060_BreedingStable', 'W090_UpgradedStable'], [[0, 4, 'sheep', 2], [1, 4, 'boar'], [0, 1], [0, 2]], options)
    const offered = untilChoice(session)
    expect(offered.map(({ labelKey }) => labelKey)).toEqual(['resources.boar', decline])
    expect(finishHarvest(session, undefined, session.resolveChoice(0, offered[0]!.value)).born).toEqual([{ sheep: 1, boar: 1 }])
  })

  it('negative: a dry stable, an animal in the house and the card in the hand give nothing', () => {
    expect(finishHarvest(game(['W060_BreedingStable'], [[0, 2, 'sheep']], options)).born).toEqual([])
    expect(finishHarvest(game([], [[0, 4, 'sheep']], options, (_state, player) => { player.minorHand = ['W060_BreedingStable'] })).born).toEqual([])
  })

  it('offers to move an animal into the stable, but not to swap one for another', () => {
    const wants = (session: GameSession) => session.withCtx(() => couldBreedMoreAfterMovingAnimals(session.state, first(session)))
    const inHouse = (_state: GameState, player: PlayerState) => { player.houseAnimals = { '1-0': 'boar' }; player.resources.boar = 1 }
    expect(wants(game(['W060_BreedingStable'], [[0, 4]], options, inHouse))).toBe(true)
    expect(wants(game(['W060_BreedingStable'], [[0, 4, 'sheep']], options, inHouse))).toBe(false)
  })
})
