import { describe, expect, it } from 'vitest'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { sessionOptions } from './_helpers/card-regression-session'

describe('Debris Dealer uses the house before renovation', () => {
  it.each([
    { from: 'wood', owner: 0, wood: 0, clay: 0 },
    { from: 'wood', owner: 1, wood: 2, clay: 0 },
    { from: 'clay', owner: 0, wood: 0, clay: 2 },
    { from: 'clay', owner: 1, wood: 0, clay: 2 },
  ] as const)('renovating $from to stone with owner $owner', ({ from, owner, wood, clay }) => {
    const session = mixedSession(7, (state, player, opponent) => {
      revealSpace(state, 'house-redevelopment')
      player.occupationPlayed = ['A087_Conservator']
      opponent.occupationPlayed = []
      state.players[owner]!.occupationPlayed.push('CWM015_DebrisDealer')
      player.houseType = from
      opponent.houseType = 'clay'
      Object.assign(player.resources, { stone: 2, reed: 1 })
      player.minorHand = ['__test_placeholder__']
    })
    const result = session.takeAction(0, 'house-redevelopment')
    expect(result.ok).toBe(true)
    expect(result.state.players[0]!.houseType).toBe('stone')
    expect(result.state.players[owner]!.resources).toMatchObject({ wood, clay })
  })
})

describe('Remodeler checks the yard after returning the chosen stable', () => {
  const adjacent = { row: 0, col: 0 }
  const distant = { row: 2, col: 4 }
  const setup = (canFreeRoom: boolean) => mixedSession(7, (state, player) => {
    revealSpace(state, 'house-redevelopment')
    player.occupationPlayed = ['CWM042_Remodeler']
    Object.assign(player.resources, { clay: 4, reed: 1 })
    player.minorHand = ['__test_placeholder__']
    player.fields = [0, 1, 2].map(row => ({ row, col: 1, stacks: [] }))
    if (!canFreeRoom) player.fields.push({ ...adjacent, stacks: [] })
    player.stableTiles = canFreeRoom ? [adjacent, distant] : [distant]
  })

  it('leaves the stable alone and renovates if no room would fit', () => {
    const r = setup(false).takeAction(0, 'house-redevelopment')
    expect(r.ok).toBe(true)
    expect(r.state.players[0]).toMatchObject({ stableTiles: [distant], rooms: 2, houseType: 'clay' })
    expect(sessionOptions(r).some(o => o.sourceCard === 'CWM042_Remodeler')).toBe(false)
  })

  it('only offers the stable whose return opens a room site', () => {
    const session = setup(true)
    const choice = resolveNonSkipChoice(session, session.takeAction(0, 'house-redevelopment'))
    expect(choice.interaction).toMatchObject({ request: { kind: 'selection', selection: { selectablePositions: [adjacent] } } })
    expect(session.commitSelectionChoice(0, { positions: [distant] }).ok).toBe(false)
    expect(session.commitSelectionChoice(0, { positions: [adjacent] }).ok).toBe(true)
    const room = session.commitSelectionChoice(0, { rooms: [adjacent] })
    expect(room.ok).toBe(true)
    expect(room.state.players[0]).toMatchObject({ stableTiles: [distant], rooms: 3, houseType: 'clay' })
  })
})
