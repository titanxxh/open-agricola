import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { emptyResources } from '../../shared/session/state-bootstrap'
import { setWorkersAtHome } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { playMinor } from './_helpers/card-regression-session'
import { playOccupation } from './_helpers/card-play-lifecycle'

const sessions: GameSession[] = []
afterEach(() => { sessions.splice(0).forEach((session) => session.dispose()) })

type Price = 'winter' | 'dwelling-mound'
const PRICES: Price[] = ['winter', 'dwelling-mound']

const priced = (price: Price, configure: (owner: PlayerState, state: GameState) => void): GameSession => {
  const winter = price === 'winter'
  const session = createWorkSession({
    seed: 4002,
    options: { playerCount: 2, ...(winter ? { enableThroughTheSeasons: true } : {}) },
    configure: (state) => {
      if (winter) state.throughTheSeasons = { startSeason: 'winter', currentSeason: 'winter' }
      state.round = 6
      state.players.forEach((player) => {
        setWorkersAtHome(state, player, 2)
        player.resources = { ...emptyResources }
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
      })
      const owner = state.players[0]!
      if (!winter) owner.minorPlayed = ['C037_DwellingMound']
      configure(owner, state)
    },
  })
  sessions.push(session)
  return session
}

const request = (response: SessionResponse) => response.interaction.stateId === 'wait' ? response.interaction.request : undefined
const source = (response: SessionResponse) => response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined

const kind = (response: SessionResponse) => request(response)?.kind ?? response.interaction.stateId
const settle = (session: GameSession, response: SessionResponse) => {
  for (let i = 0; i < 4 && kind(response) === 'choice' && source(response) === 'A105_BarrowPusher'; i++) {
    const value = request(response)!.options!.find((option) => option.value !== '__skip__')!.value
    response = session.resolveChoice(0, value)
    expect(response.ok, response.error).toBe(true)
  }
  return response
}
const plow = (session: GameSession, tile: { row: number; col: number }) => {
  const response = session.commitSelectionChoice(0, { tile })
  expect(response.ok, response.error).toBe(true)
  return settle(session, response)
}
const goods = (session: GameSession) => {
  const owner = session.getState().state.players[0]!
  return { resources: { ...owner.resources }, minorHand: [...owner.minorHand], fields: owner.fields.length, stables: owner.stableTiles.length }
}

describe('G002_BorrowedPlow checks only that its first plow can be paid', () => {
  const setup = (price: Price, food: number, configure: (owner: PlayerState) => void = () => {}) => priced(price, (owner) => {
    owner.minorHand = ['G002_BorrowedPlow']
    owner.occupationPlayed = ['a', 'b', 'c']
    owner.resources.wood = 1
    owner.resources.food = food
    configure(owner)
  })

  it.each(PRICES)('with a %s plow price, 3 food cannot play it', (price) => {
    const session = setup(price, 3)
    const response = playMinor(session, 'G002_BorrowedPlow')
    expect(kind(response)).not.toBe('engine-blocked')
    expect(response.state.players[0]!.minorHand).toContain('G002_BorrowedPlow')
    expect(response.state.players[0]!.resources.food).toBe(3)
  })

  it.each(PRICES)('with a %s plow price, 4 food plows once, skips the unpayable second plow, and undo restores the play', (price) => {
    const session = setup(price, 4)
    const before = goods(session)
    let response = playMinor(session, 'G002_BorrowedPlow')
    expect(response.state.players[0]!.minorHand).not.toContain('G002_BorrowedPlow')
    expect(kind(response)).toBe('farm-select')
    response = plow(session, { row: 0, col: 0 })
    expect(kind(response)).toBe('confirm-next-player')
    expect(response.state.players[0]!.fields).toHaveLength(1)
    expect(response.state.players[0]!.resources.food).toBe(0)
    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    expect(goods(session)).toEqual(before)
  })

  it.each(PRICES)('with a %s plow price, 4 food and A105_BarrowPusher plow both fields', (price) => {
    const session = setup(price, 4, (owner) => { owner.occupationPlayed = ['a', 'b', 'A105_BarrowPusher'] })
    playMinor(session, 'G002_BorrowedPlow')
    plow(session, { row: 0, col: 0 })
    const response = plow(session, { row: 0, col: 1 })
    expect(kind(response)).not.toBe('engine-blocked')
    expect(response.state.players[0]!.fields).toHaveLength(2)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 1, clay: 2 })
  })

  it.each(PRICES)('with a %s plow price, 4 food and 1 grain leave a window to convert the grain and plow the second field', (price) => {
    const session = setup(price, 4, (owner) => { owner.resources.grain = 1 })
    playMinor(session, 'G002_BorrowedPlow')
    const offered = plow(session, { row: 0, col: 0 })
    expect(offered.interaction.promptKey).toBe('ui.interactionBeforeAnytime')
    expect(offered.state.players[0]!.resources).toMatchObject({ food: 0, grain: 1 })

    const skipped = session.resolveChoice(0, 'continue')
    expect(kind(skipped)).toBe('confirm-next-player')
    expect(skipped.state.players[0]!.fields).toHaveLength(1)
    expect(skipped.state.players[0]!.resources).toMatchObject({ food: 0, grain: 1 })
    expect(session.undoStep(0).interaction.promptKey).toBe('ui.interactionBeforeAnytime')

    const menu = request(session.takeAnytimeAction(0, 'exchange'))
    session.resolveChoice(0, menu!.options!.find((option) => option.effectPreview?.resourcesPaid?.grain === 1)!.value)
    expect(kind(session.resolveChoice(0, 'continue'))).toBe('farm-select')
    const done = plow(session, { row: 0, col: 1 })
    expect(kind(done)).toBe('confirm-next-player')
    expect(done.state.players[0]!.fields).toHaveLength(2)
    expect(done.state.players[0]!.resources).toMatchObject({ food: 0, grain: 0 })
  })
})

describe('F001_ChangingPlans checks only that its first plow can be paid', () => {
  const tiles = [{ row: 0, col: 1 }, { row: 0, col: 2 }]
  const setup = (price: Price, food: number, configure: (owner: PlayerState) => void = () => {}) => priced(price, (owner) => {
    owner.minorHand = ['F001_ChangingPlans']
    owner.stableTiles = tiles
    owner.pastures = [{ id: 'p', tiles, animalType: null, animalCount: 0 }] as never
    for (let row = 0; row < 3; row++) for (let col = row ? 1 : 0; col < 5; col++) {
      if (row === 0 && (col === 1 || col === 2) || row === 2 && col > 2) continue
      owner.fields.push({ row, col, stacks: [] })
    }
    owner.resources.food = food
    configure(owner)
  })

  it.each(PRICES)('with a %s plow price, 0 food cannot play it', (price) => {
    const response = playMinor(setup(price, 0), 'F001_ChangingPlans')
    expect(kind(response)).not.toBe('engine-blocked')
    expect(response.state.players[0]!.minorHand).toContain('F001_ChangingPlans')
  })

  it.each(PRICES)('with a %s plow price, 1 food and A105_BarrowPusher return two stables and plow both', (price) => {
    const session = setup(price, 1, (owner) => { owner.occupationPlayed = ['A105_BarrowPusher'] })
    const response = playMinor(session, 'F001_ChangingPlans')
    expect(request(response)).toMatchObject({ selection: { maxSelections: 2 } })
    expect(session.commitSelectionChoice(0, { positions: tiles }).ok).toBe(true)
    plow(session, { row: 2, col: 4 })
    const done = plow(session, { row: 2, col: 3 })
    expect(kind(done)).not.toBe('engine-blocked')
    expect(done.state.players[0]!.fields).toHaveLength(11)
    expect(done.state.players[0]!.stableTiles).toHaveLength(0)
  })

  it.each(PRICES)('with a %s plow price, 1 food without other income skips the second plow and one stable works after undo', (price) => {
    const session = setup(price, 1)
    const before = goods(session)
    let response = playMinor(session, 'F001_ChangingPlans')
    expect(request(response)).toMatchObject({ selection: { maxSelections: 2 } })
    expect(session.commitSelectionChoice(0, { positions: tiles }).ok).toBe(true)
    response = plow(session, { row: 2, col: 4 })
    expect(kind(response)).toBe('confirm-next-player')
    expect(response.state.players[0]!.fields).toHaveLength(10)
    expect(response.state.players[0]!.stableTiles).toHaveLength(0)
    expect(session.undoAction().ok).toBe(true)
    expect(goods(session)).toEqual(before)
    playMinor(session, 'F001_ChangingPlans')
    expect(session.commitSelectionChoice(0, { positions: tiles.slice(0, 1) }).ok).toBe(true)
    response = plow(session, { row: 2, col: 4 })
    expect(kind(response)).toBe('confirm-next-player')
    expect(response.state.players[0]!).toMatchObject({ resources: { food: 0 }, stableTiles: [tiles[1]] })
    expect(response.state.players[0]!.fields).toHaveLength(10)
  })
})

describe('H090_SelfMadeMan plows only when the plow can be paid', () => {
  const play = (price: Price, food: number, configure: (owner: PlayerState) => void = () => {}) => {
    const session = priced(price, (owner) => {
      owner.occupationHand = ['H090_SelfMadeMan']
      owner.resources.food = food
      configure(owner)
    })
    return { session, response: playOccupation(session, 'H090_SelfMadeMan') }
  }

  it.each(PRICES)('with a %s plow price and no food it only renovates', (price) => {
    const { response } = play(price, 0)
    expect(request(response)?.kind).not.toBe('engine-blocked')
    expect(request(response)?.kind).not.toBe('farm-select')
    const owner = response.state.players[0]!
    expect(owner.occupationPlayed).toContain('H090_SelfMadeMan')
    expect(owner.houseType).toBe('clay')
    expect(owner.fields).toHaveLength(0)
  })

  it.each(PRICES)('with a %s plow price and 1 food it renovates and must plow', (price) => {
    const { session, response } = play(price, 1)
    expect(request(response)?.kind).toBe('farm-select')
    expect(response.state.players[0]!.houseType).toBe('clay')
    const next = session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })
    expect(next.ok, next.error).toBe(true)
    expect(next.state.players[0]!.fields).toHaveLength(1)
    expect(next.state.players[0]!.resources.food).toBe(0)
  })

  it('offers the plow when only the renovation reward pays for it', () => {
    for (const skip of [true, false]) {
      const { session, response } = play('winter', 1, (owner) => {
        owner.occupationPlayed = ['A110_Roughcaster']
        owner.houseType = 'clay'
      })
      expect(response.state.players[0]!).toMatchObject({ houseType: 'stone', resources: { food: 3 } })
      expect(source(response)).toBe('H090_SelfMadeMan')
      const values = request(response)?.options?.map((option) => option.value) ?? []
      expect(values).toContain('__skip__')
      const chosen = session.resolveChoice(0, skip ? '__skip__' : values.find((value) => value !== '__skip__')!)
      expect(chosen.ok, chosen.error).toBe(true)
      if (skip) {
        expect(request(chosen)?.kind).not.toBe('farm-select')
        expect(chosen.state.players[0]!.fields).toHaveLength(0)
        continue
      }
      const plowed = session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })
      expect(plowed.ok, plowed.error).toBe(true)
      expect(plowed.state.players[0]!).toMatchObject({ fields: [{ row: 0, col: 2 }], resources: { food: 2 } })
    }
  })
})
