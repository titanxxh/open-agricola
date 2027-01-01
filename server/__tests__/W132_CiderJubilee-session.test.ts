import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, canPlayFromHand, disposeIrrigationSessions, expectOffer, farmer, irrigationGame, restored, startNextRound,
} from './_helpers/irrigation-card-session'
import { accept, skip } from './_helpers/single-card-session'

const CARD_ID = 'W132_CiderJubilee'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W132 Cider Jubilee: %s', (_name, options) => {
  const ANIMALS = ['sheep', 'boar', 'cattle'] as const
  const farm = (round = 12, configure: (player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.occupationPlayed = ['A114_Conjurer', 'A115_ChiefForester', 'A116_WoodHarvester']
    player.pastures = ANIMALS.map((animalType, row) => ({ id: `pasture-${row}`, tiles: [at(row, 4)], animalType, animalCount: 1 }))
    for (const animal of ANIMALS) player.resources[animal] = 1
    configure(player)
    enterHarvestRound(state, round - 1)
  }, options)
  const family = (session: ReturnType<typeof farm>) => farmer(session).workers.filter(({ isActive }) => isActive).length

  it('positive: grows the family without room at the start of round 12', () => {
    const session = farm()
    const offered = startNextRound(session)
    expect(offered.state.round).toBe(12)
    expectOffer(offered, CARD_ID)
    const copy = restored(session)
    for (const entry of [session, copy]) {
      accept(entry, entry.getState())
      expect([farmer(entry).rooms, family(entry)]).toEqual([2, 3])
    }
  })

  it('negative: nothing when declined', () => {
    const session = farm()
    skip(session, startNextRound(session))
    expect(family(session)).toBe(2)
  })

  it.each<[string, number, (player: PlayerState) => void]>([
    ['in another round', 13, () => {}],
    ['with 2 occupations', 12, player => { player.occupationPlayed.pop() }],
    ['without cattle', 12, player => { player.pastures.pop(); player.resources.cattle = 0 }],
  ])('negative: no offer %s', (_case, round, configure) => {
    const session = farm(round, configure)
    expect(JSON.stringify(startNextRound(session).interaction)).not.toContain(CARD_ID)
    expect(session.state.round).toBe(round)
    expect(family(session)).toBe(2)
  })

  it('can be played in round 11, but not later', () => {
    const shop = (round: number) => irrigationGame((state, player) => {
      state.round = round
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.resources.cider = 2
    }, options)
    expect([11, 12].map(round => canPlayFromHand(shop(round), CARD_ID))).toEqual([true, false])
  })
})
