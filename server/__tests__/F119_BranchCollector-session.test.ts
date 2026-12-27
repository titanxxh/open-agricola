import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { cardSession, disposeCardSessions, goodsOf, ok, waiting } from './_helpers/single-card-session'

const id = 'F119_BranchCollector'
afterEach(disposeCardSessions)

const start = (configure: (player: PlayerState, opponent: PlayerState) => void, round = 2) =>
  cardSession({ round }, (player, state) => {
    player.occupationPlayed = [id]
    for (const participant of state.players) participant.resources.food = 10
    revealRoundSpaces(state, 'house-redevelopment', 'major-improvement')
    configure(player, state.players[1]!)
  })

const buildRooms = (session: ReturnType<typeof start>, seat: number, rooms: { row: number; col: number }[]) => {
  const r = ok(session.takeAction(seat, 'farm-expansion'))
  const construct = r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'
    ? r.interaction.request.options?.find(option => option.labelKey === 'actions.construct.name')
    : undefined
  if (construct) ok(session.resolveChoice(seat, construct.value))
  return ok(session.commitSelectionChoice(seat, { rooms }))
}

describe('F119 Branch Collector', () => {
  it('gives one wood for one payment of clay for two rooms', () => {
    const session = start(player => {
      player.houseType = 'clay'
      Object.assign(player.resources, { clay: 10, reed: 4 })
    })
    const r = buildRooms(session, 0, [{ row: 0, col: 0 }, { row: 0, col: 1 }])
    expect(r.state.players[0]!.rooms).toBe(4)
    expect(goodsOf(r)).toMatchObject({ wood: 1, clay: 0, reed: 0 })
    expect(waiting(r).request.kind).toBe('confirm-next-player')
  })

  it('gives one wood when a renovation spends clay', () => {
    const session = start(player => Object.assign(player.resources, { clay: 2, reed: 1 }), 6)
    const r = ok(session.takeAction(0, 'house-redevelopment'))
    expect(r.state.players[0]!.houseType).toBe('clay')
    expect(goodsOf(r)).toMatchObject({ wood: 1, clay: 0, reed: 0 })
  })

  it('gives one wood when an improvement is paid with stone', () => {
    const session = start(player => Object.assign(player.resources, { clay: 3, stone: 1 }))
    ok(session.takeAction(0, 'major-improvement'))
    const r = ok(session.resolveChoice(0, 'Major_ClayOven'))
    expect(r.state.players[0]!.improvements).toContain('Major_ClayOven')
    expect(goodsOf(r)).toMatchObject({ wood: 1, clay: 0, stone: 0 })
  })

  it('gives nothing for a later wood payment in the same action', () => {
    const session = start(player => {
      player.minorHand = ['B064_MillWheel']
      Object.assign(player.resources, { clay: 2, reed: 1, wood: 2 })
    }, 6)
    let r = ok(session.takeAction(0, 'house-redevelopment'))
    expect(goodsOf(r)).toMatchObject({ wood: 3, clay: 0, reed: 0 })
    for (let step = 0; step < 3 && r.state.players[0]!.minorHand.includes('B064_MillWheel'); step += 1) {
      const options = waiting(r).request.options ?? []
      const next = options.find(option => option.value === 'B064_MillWheel') ?? options.find(option => option.value.startsWith('action-improvement-'))
      expect(next, JSON.stringify(options)).toBeDefined()
      r = ok(session.resolveChoice(0, next!.value))
    }
    expect(r.state.players[0]!.minorPlayed).toContain('B064_MillWheel')
    expect(goodsOf(r).wood).toBe(1)
  })

  it('gives nothing for a room paid only with wood and reed', () => {
    const session = start(player => Object.assign(player.resources, { wood: 5, reed: 2 }))
    const r = buildRooms(session, 0, [{ row: 0, col: 0 }])
    expect(r.state.players[0]!.rooms).toBe(3)
    expect(goodsOf(r)).toMatchObject({ wood: 0, reed: 0 })
  })

  it('gives nothing when another player spends clay', () => {
    const session = start((_, opponent) => {
      opponent.houseType = 'clay'
      Object.assign(opponent.resources, { clay: 5, reed: 2 })
    })
    ok(session.takeAction(0, 'day-laborer'))
    ok(session.resolveChoice(0, 'confirm'))
    const r = buildRooms(session, 1, [{ row: 0, col: 0 }])
    expect(r.state.players[1]!.rooms).toBe(3)
    expect(goodsOf(r, 0).wood).toBe(0)
    expect(goodsOf(r, 1)).toMatchObject({ wood: 0, clay: 0 })
  })
})
