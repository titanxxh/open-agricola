import { afterEach, describe, expect, it } from 'vitest'
import type { FarmTilePosition, GameState, PlayerState } from '../../shared/contract/types'
import { irrigationVariants, space } from './_helpers/irrigation-fixtures'
import { at, disposeIrrigationSessions, farmer, irrigationGame, restored } from './_helpers/irrigation-card-session'
import { ok, settle } from './_helpers/single-card-session'
import { revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'W099_SharedOasis'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W099 Shared Oasis: %s', (_name, options) => {
  const ranch = (pastures: FarmTilePosition[][], configure: (state: GameState, player: PlayerState) => void = () => {}) => {
    const session = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.resources.sheep = 2
      player.houseAnimals = { '1-0': 'sheep' }
      player.pastures = pastures.map((tiles, index) => index === 0
        ? { id: 'p0', tiles, animalType: 'sheep', animalCount: 1 } : { id: `p${index}`, tiles, animalType: null, animalCount: 0 })
      revealRoundSpaces(state, 'pig-market')
      space(state, 'pig-market').resources.boar = 1
      configure(state, player)
    }, options)
    settle(session, ok(session.takeAction(0, 'pig-market')))
    return session
  }
  const animals = (session: ReturnType<typeof ranch>) => {
    const { sheep, boar } = farmer(session).resources
    return sheep + boar
  }

  it('positive: the only pasture holds 2 animal types when it has water', () => {
    const session = ranch([[at(0, 4)]])
    expect(farmer(session).resources).toMatchObject({ sheep: 2, boar: 1 })
    expect(farmer(restored(session)).resources).toMatchObject({ sheep: 2, boar: 1 })
  })

  it('positive: the pasture holds no more animals and no third type', () => {
    const session = ranch([[at(0, 4)]])
    revealRoundSpaces(session.state, 'cattle-market')
    space(session.state, 'cattle-market').resources.cattle = 1
    session.state.currentPlayerIndex = 0
    session.loadState(session.state)
    const reorg = ok(session.takeAction(0, 'cattle-market'))
    if (reorg.interaction.stateId !== 'wait' || reorg.interaction.request.kind !== 'animal-reorg') throw new Error('no reorganization')
    const { zones } = reorg.interaction.request
    const fill = (animalCounts: Record<string, number>) => zones.map(zone => zone.zoneType === 'pasture'
      ? { ...zone, animalType: null, animalCount: Object.values(animalCounts).reduce((sum, count) => sum + count, 0), animalCounts }
      : { ...zone, animalType: null, animalCount: 0, animalCounts: {} })
    expect(session.resolveChoice(0, 'confirm', { zones: fill({ sheep: 2, boar: 1 }) }).ok).toBe(false)
    expect(session.resolveChoice(0, 'confirm', { zones: fill({ sheep: 1, boar: 1, cattle: 1 }) }).ok).toBe(false)
    expect(session.resolveChoice(0, 'confirm', { zones: fill({ sheep: 1, cattle: 1 }) }).ok).toBe(true)
  })

  it('negative: a dry pasture, a second pasture or the card in the hand keep to 1 type', () => {
    expect(animals(ranch([[at(0, 3)]]))).toBe(2)
    expect(animals(ranch([[at(0, 4)]], (_state, player) => { player.minorPlayed = []; player.minorHand = [CARD_ID] }))).toBe(2)
    const two = ranch([[at(0, 4)], [at(1, 4)]], (_state, player) => {
      player.resources.sheep = 3
      player.pastures[1] = { ...player.pastures[1]!, animalType: 'sheep', animalCount: 1 }
    })
    expect(farmer(two).pastures.every(({ animalCounts = {} }) => Object.values(animalCounts).filter(Boolean).length <= 1)).toBe(true)
  })
})
