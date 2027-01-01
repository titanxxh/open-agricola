import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { computeAnimalZones } from '../../shared/domain/animal-zones'
import { getAssignedAnimalsByType } from '../../shared/domain/animals'
import { countUnusedFarmyardSpaces } from '../../shared/domain/farmyard-usage'
import { answerHarvest, irrigationVariants, space } from './_helpers/irrigation-fixtures'
import { disposeIrrigationSessions, farmer, irrigationGame, restored, tree } from './_helpers/irrigation-card-session'
import { field, ok, settle } from './_helpers/single-card-session'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { markAllWorkersUsed } from '../../shared/domain/player'

const CARD_ID = 'W035_MarshyPasture'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W035 Marshy Pasture: %s', (_name, options) => {
  const ranch = (sheep: number, configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      revealRoundSpaces(state, 'sheep-market')
      space(state, 'sheep-market').resources.sheep = sheep
      configure(state, player)
    }, options)
  const zones = (session: ReturnType<typeof ranch>) => session.withCtx(() => computeAnimalZones(farmer(session), session.state))
    .filter(({ cardId }) => cardId === CARD_ID)
  const take = (session: ReturnType<typeof ranch>) => settle(session, ok(session.takeAction(0, 'sheep-market')))

  it('positive: holds 1 animal in each unused space with water, which stays unused', () => {
    const session = ranch(5)
    const { state, scores } = take(session)
    expect(getAssignedAnimalsByType(state.players[0]!, state).sheep).toBe(4)
    expect(zones(session).map(({ farmPosition, animalCount }) => [farmPosition!.col, animalCount])).toEqual([[4, 1], [4, 1], [4, 1]])
    expect(countUnusedFarmyardSpaces(state.players[0]!)).toBe(13)
    expect(scores[0]!.categories.find(({ key }) => key === 'empty')?.quantity).toBe(13)
    expect(farmer(restored(session)).resources.sheep).toBe(4)
  })

  it('positive: holds different animals in different spaces, and canals open more spaces', () => {
    const session = ranch(1, (state, player) => {
      player.canals = ['V-0-4']
      player.resources.cattle = 1
      player.houseAnimals = { '1-0': 'cattle' }
      state.round = 10
      revealRoundSpaces(state, 'pig-market')
      space(state, 'pig-market').resources.boar = 1
    })
    expect(zones(session)).toHaveLength(4)
    take(session)
    session.state.currentPlayerIndex = 0
    session.loadState(session.state)
    settle(session, ok(session.takeAction(0, 'pig-market')))
    expect(farmer(session).resources).toMatchObject({ sheep: 1, boar: 1, cattle: 1 })
  })

  it('negative: used and dry spaces and the card in the hand hold nothing', () => {
    expect(zones(ranch(1, (_state, player) => {
      player.fields = [field(0, 4)]
      player.fruitTrees = [tree(1, 4)]
      player.stableTiles = [{ row: 2, col: 4 }]
    }))).toEqual([])
    expect(take(ranch(3, (_state, player) => { player.minorPlayed = []; player.minorHand = [CARD_ID] })).state.players[0]!.resources.sheep).toBe(1)
  })

  it('negative: the animals there do not breed', () => {
    const session = ranch(2)
    take(session)
    session.state.round = 4
    for (const player of session.state.players) markAllWorkersUsed(session.state, player)
    session.loadState(session.state)
    answerHarvest(session)
    expect(session.state.round).toBe(5)
    expect(farmer(session).resources.sheep).toBe(2)
  })
})
