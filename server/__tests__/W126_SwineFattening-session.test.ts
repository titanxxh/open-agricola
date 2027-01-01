import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, changedGoods, disposeIrrigationSessions, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { ok, settle, stock, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W126_SwineFattening'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W126 Swine Fattening: %s', (_name, options) => {
  const sty = (boar: number, fruit: number, configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    state.round = 10
    revealRoundSpaces(state, 'pig-market', 'sheep-market')
    player.minorPlayed = [CARD_ID]
    player.pastures = [{ id: 'sty', tiles: [at(0, 3), at(0, 4)], animalType: null, animalCount: 0 }]
    player.resources.fruit = fruit
    stock(state, 'pig-market', { boar })
    configure(state, player)
  }, options)
  const visit = (session: GameSession, spaceId = 'pig-market', seat = 0) => {
    const gained = changedGoods(session)
    expectTurnEnd(settle(session, ok(session.takeAction(seat, spaceId))))
    return gained()
  }

  it('positive: as much fruit as boar gives 1 food per boar', () => {
    expect(visit(sty(2, 2))).toEqual({ boar: 2, food: 2 })
    expect(visit(sty(1, 3))).toEqual({ boar: 1, food: 1 })
  })

  it('positive: counts the boar that the farm already had', () => {
    const session = sty(1, 3, (_state, player) => {
      player.resources.boar = 2
      Object.assign(player.pastures[0]!, { animalType: 'boar', animalCount: 2 })
    })
    expect(visit(session)).toEqual({ boar: 1, food: 3 })
  })

  it('positive: does not count boar that find no place', () => {
    const session = sty(2, 1, (_state, player) => { player.pastures = [] })
    const reorganize = waiting(ok(session.takeAction(0, 'pig-market')))
    expect(reorganize.request.kind).toBe('animal-reorg')
    if (reorganize.request.kind !== 'animal-reorg') return
    expectTurnEnd(session.resolveChoice(0, 'confirm', { zones: reorganize.request.zones }))
    expect(farmer(session).resources).toMatchObject({ boar: 1, food: 21 })
  })

  it('negative: less fruit than boar, another market and another player give no food', () => {
    expect(visit(sty(2, 1))).toEqual({ boar: 2 })
    expect(visit(sty(0, 3, state => stock(state, 'sheep-market', { sheep: 1 })), 'sheep-market')).toEqual({ sheep: 1 })
    const other = sty(1, 3, state => { state.currentPlayerIndex = 1 })
    const owner = changedGoods(other)
    expectTurnEnd(settle(other, ok(other.takeAction(1, 'pig-market'))))
    expect(owner()).toEqual({})
  })
})
