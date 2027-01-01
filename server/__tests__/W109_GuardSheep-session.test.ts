import { afterEach, describe, expect, it } from 'vitest'
import type { FruitTree, GameState, PlayerState } from '../../shared/contract/types'
import { computeAnimalZones } from '../../shared/domain/animal-zones'
import { irrigationVariants, space } from './_helpers/irrigation-fixtures'
import { disposeIrrigationSessions, farmer, irrigationGame, restored, tree } from './_helpers/irrigation-card-session'
import { ok, settle } from './_helpers/single-card-session'
import { revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'W109_GuardSheep'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W109 Guard Sheep: %s', (_name, options) => {
  const orchard = (trees: FruitTree[], configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.fruitTrees = trees
      state.round = 10
      revealRoundSpaces(state, 'sheep-market', 'pig-market')
      space(state, 'sheep-market').resources.sheep = 5
      space(state, 'pig-market').resources.boar = 3
      configure(state, player)
    }, options)
  const take = (session: ReturnType<typeof orchard>, spaceId = 'sheep-market') => settle(session, ok(session.takeAction(0, spaceId)))

  it('positive: holds 1 sheep on each space with a fruit tree, with or without water', () => {
    const session = orchard([tree(0, 2), tree(0, 3, 4)])
    expect(take(session).state.players[0]!.resources.sheep).toBe(3)
    const copy = restored(session)
    expect(copy.withCtx(() => computeAnimalZones(farmer(copy), copy.state)).filter(({ cardId }) => cardId === CARD_ID)
      .map(({ capacity, animalCount }) => [capacity, animalCount])).toEqual([[1, 1], [1, 1]])
  })

  it('negative: no other animals, no spaces without trees, and nothing from the hand', () => {
    expect(take(orchard([tree(0, 2), tree(0, 3)]), 'pig-market').state.players[0]!.resources.boar).toBe(1)
    expect(take(orchard([])).state.players[0]!.resources.sheep).toBe(1)
    expect(take(orchard([tree(0, 2)], (_state, player) => {
      player.minorPlayed = []
      player.minorHand = [CARD_ID]
    })).state.players[0]!.resources.sheep).toBe(1)
  })
})
