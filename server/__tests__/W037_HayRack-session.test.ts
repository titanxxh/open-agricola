import { afterEach, describe, expect, it } from 'vitest'
import type { FarmTilePosition, PlayerState } from '../../shared/contract/types'
import { answerHarvest, enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import { at, disposeIrrigationSessions, goodsFrom, irrigationGame } from './_helpers/irrigation-card-session'

const CARD_ID = 'W037_HayRack'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W037 Hay Rack: %s', (_name, options) => {
  const pasture = (animalType: 'sheep' | 'boar' | 'cattle', animalCount: number, ...tiles: FarmTilePosition[]): PlayerState['pastures'][number] =>
    ({ id: `pasture-${tiles[0]!.row}-${tiles[0]!.col}`, tiles, animalType, animalCount })
  const harvest = (pastures: PlayerState['pastures'], canals: string[] = [], round = 4) => {
    const session = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.pastures = pastures
      player.canals = canals
      for (const { animalType, animalCount } of pastures) player.resources[animalType!] = (player.resources[animalType!] ?? 0) + animalCount
      enterHarvestRound(state, round)
    }, options)
    answerHarvest(session)
    return goodsFrom(session, CARD_ID)
  }

  it.each([
    ['3 sheep at the river', [pasture('sheep', 3, at(0, 4), at(1, 4))], []],
    ['4 cattle at the river', [pasture('cattle', 4, at(0, 4), at(1, 4))], []],
    ['3 boar next to a canal', [pasture('boar', 3, at(1, 2), at(1, 3))], ['H-1-4', 'V-1-4']],
    ['2 pastures, still 1 grain', [pasture('sheep', 3, at(0, 4), at(0, 3)), pasture('boar', 3, at(1, 4), at(1, 3))], []],
  ])('positive: %s', (_case, pastures, canals) => {
    expect(harvest(pastures, canals)).toEqual([{ grain: 1 }])
  })

  it.each([
    ['2 animals', [pasture('sheep', 2, at(0, 4), at(1, 4))], [], 4],
    ['3 animals in 2 pastures', [pasture('sheep', 2, at(0, 4)), pasture('sheep', 1, at(1, 4))], [], 4],
    ['a dry pasture', [pasture('sheep', 3, at(1, 2), at(1, 3))], [], 4],
    ['a round without a harvest', [pasture('sheep', 3, at(0, 4), at(1, 4))], [], 3],
  ])('negative: nothing for %s', (_case, pastures, canals, round) => {
    expect(harvest(pastures, canals, round)).toEqual([])
  })
})
