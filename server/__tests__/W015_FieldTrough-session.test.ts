import { afterEach, describe, expect, it } from 'vitest'
import type { FarmTilePosition, GameState, PlayerState } from '../../shared/contract/types'
import { computeAnimalZones } from '../../shared/domain/animal-zones'
import { irrigationVariants, space } from './_helpers/irrigation-fixtures'
import { at, buildCanals, disposeIrrigationSessions, farmer, irrigationGame } from './_helpers/irrigation-card-session'
import { ok, settle } from './_helpers/single-card-session'
import { revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'W015_FieldTrough'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W015 Field Trough: %s', (_name, options) => {
  const ranch = (pastures: FarmTilePosition[][], configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.pastures = pastures.map((tiles, index) => ({ id: `p${index}`, tiles, animalType: null, animalCount: 0 }))
      revealRoundSpaces(state, 'sheep-market')
      space(state, 'sheep-market').resources.sheep = 4
      configure(state, player)
    }, options)
  const capacities = (session: ReturnType<typeof ranch>) => session.withCtx(() => computeAnimalZones(farmer(session), session.state))
    .filter(({ zoneType }) => zoneType === 'pasture').map(({ capacity }) => capacity)
  const keptSheep = (session: ReturnType<typeof ranch>) =>
    settle(session, ok(session.takeAction(0, 'sheep-market'))).state.players[0]!.resources.sheep

  it('positive: a pasture with water holds 1 more animal', () => {
    const session = ranch([[at(0, 4)], [at(1, 3), at(1, 4)], [at(0, 2)]])
    expect(capacities(session)).toEqual([3, 5, 2])
    expect(keptSheep(ranch([[at(0, 4)]]))).toBe(4)
  })

  it('positive: adds 1 after a stable doubles the pasture, and follows new canals', () => {
    expect(capacities(ranch([[at(0, 4)]], (_state, player) => { player.stableTiles = [at(0, 4)] }))).toEqual([5])
    const session = ranch([[at(0, 3)]], (_state, player) => { player.resources.wood = 2 })
    expect(capacities(session)).toEqual([2])
    buildCanals(session, ['H-1-4', 'H-1-3'])
    expect(capacities(session)).toEqual([3])
  })

  it('negative: dry pastures and the card in the hand hold no more', () => {
    expect(keptSheep(ranch([[at(0, 3)]]))).toBe(3)
    expect(keptSheep(ranch([[at(0, 4)]], (_state, player) => {
      player.minorPlayed = []
      player.minorHand = [CARD_ID]
    }))).toBe(3)
  })
})
