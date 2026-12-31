import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { getAvailableStableSupplyCount, getOwnOrdinaryFenceReserveCount } from '../../shared/domain/supply-tokens'
import type { GameSession } from '../game/authoritative-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, endRound, field, goodsOf, ok, scheduled, use } from './_helpers/single-card-session'

const id = 'G151_BuildingPlanner'
afterEach(disposeCardSessions)

const play = (round: number, configure?: (player: PlayerState, state: GameState) => void) => {
  const s = cardSession({ round }, (player, state) => {
    player.occupationHand = [id]
    Object.assign(player.resources, { wood: 10, reed: 2, food: 10 })
    configure?.(player, state)
  })
  return { s, r: playOccupation(s, id) }
}

const startNextRound = (s: GameSession, selection?: Record<string, unknown>) => endRound(s, (interaction, session) => {
  const { request, playerIndex } = interaction
  if (request.kind === 'farm-select') return selection ? session.commitSelectionChoice(playerIndex, selection) : undefined
  const own = request.options?.find(option => option.sourceCard === id && !option.disabled)
  const decline = request.options?.find(option => (option.value === '__skip__' || option.value === '__pass__') && !option.disabled)
  if (!own) return undefined
  return session.resolveChoice(playerIndex, selection || !decline ? own.value : decline.value)
})

const acceptWithoutTilePrompt = (s: GameSession) => {
  const prompts: string[] = []
  const next = endRound(s, (interaction, session) => {
    prompts.push(interaction.request.kind)
    const own = interaction.request.options?.find(option => option.sourceCard === id && !option.disabled)
    return own ? session.resolveChoice(interaction.playerIndex, own.value) : undefined
  })
  return { next, prompts }
}

describe('G151 Building Planner', () => {
  it('places a stable, four fences and a wood room on round spaces 6, 8 and 10 and holds those pieces back', () => {
    const { s, r } = play(3)
    expect(r.state.players[0]!.occupationPlayed).toContain(id)
    expect(scheduled(r, id)).toEqual([[6, { stable: 1 }], [8, { fence: 4 }], [10, {}]])
    expect(r.state.futureMeeples.find(entry => entry.cardId === id && entry.round === 10)?.roomType).toBe('wood')
    const markers = (s.buildSyncPayload(r, []).state.players[0]!.scheduledEffects ?? []).filter(effect => effect.sourceCard === id)
    expect(markers.map(({ round, description }) => [round, description.kind === 'action' ? description.effectPreview : undefined])).toEqual([
      [6, { kind: 'futureSchedule', entries: [{ round: 6, resources: {}, actions: [{ kind: 'stable', amount: 1, resourcesPaid: { wood: 1 } }] }] }],
      [8, { kind: 'futureSchedule', entries: [{ round: 8, resources: {}, actions: [{ kind: 'fence', amount: 4 }] }] }],
      [10, { kind: 'futureSchedule', entries: [{ round: 10, resources: {}, roomType: 'wood' }] }],
    ])
    s.withCtx(() => {
      expect(getOwnOrdinaryFenceReserveCount(s.state.players[0]!)).toBe(11)
      expect(getAvailableStableSupplyCount(s.state, s.state.players[0]!)).toBe(3)
    })
  })

  it('builds the stable at the start of round 6 paying 1 wood less', () => {
    const { s } = play(5)
    const next = startNextRound(s, { stables: [{ row: 0, col: 1 }] })
    expect(next.state.round).toBe(6)
    expect(next.state.players[0]!.stableTiles).toEqual([{ row: 0, col: 1 }])
    expect(goodsOf(next).wood).toBe(9)
  })

  it('builds the stable on its only legal tile without asking for the tile', () => {
    const { s } = play(5, player => {
      const rooms = new Set(player.roomTiles.map(({ row, col }) => `${row}-${col}`))
      player.fields = [0, 1, 2].flatMap(row => [0, 1, 2, 3, 4].map(col => field(row, col)))
        .filter(({ row, col }) => !rooms.has(`${row}-${col}`) && (row !== 0 || col !== 4))
    })
    const { next, prompts } = acceptWithoutTilePrompt(s)
    expect(prompts).not.toContain('farm-select')
    expect(next.state.round).toBe(6)
    expect(next.state.players[0]!.stableTiles).toEqual([{ row: 0, col: 4 }])
    expect(goodsOf(next).wood).toBe(9)
  })

  it('lets other stable discounts apply to that stable', () => {
    const { s } = play(5, player => { player.minorPlayed = ['F014_Gimlet'] })
    const next = startNextRound(s, { stables: [{ row: 0, col: 1 }] })
    expect(next.state.players[0]!.stableTiles).toEqual([{ row: 0, col: 1 }])
    expect(goodsOf(next).wood).toBe(10)
  })

  it('skips the stable without a prompt when its owner cannot pay for it at round 6', () => {
    const { s } = play(5)
    s.state.players[0]!.resources.wood = 0
    s.loadState(s.state)
    const next = endRound(s)
    expect(next.state.round).toBe(6)
    expect(next.state.players[0]!.stableTiles).toEqual([])
  })

  it('builds exactly four fences at the start of round 8 paying 1 wood less', () => {
    const { s, r } = play(7)
    expect(scheduled(r, id)).toEqual([[8, { fence: 4 }], [10, {}]])
    const next = startNextRound(s, { edges: ['H-2-2', 'H-3-2', 'V-2-2', 'V-2-3'] })
    expect(next.state.round).toBe(8)
    expect(next.state.players[0]!.fenceSegments).toHaveLength(4)
    expect(goodsOf(next).wood).toBe(7)
    s.withCtx(() => expect(getOwnOrdinaryFenceReserveCount(s.state.players[0]!)).toBe(11))
  })

  it.each([2, 5])('checks the round 8 discount together with %i free fences from Ash Trees', stored => {
    const { s } = play(7, player => {
      player.pastures = []
      player.resources.wood = 0
      player.minorPlayed = ['E074_AshTrees']
      player.cardStates.E074_AshTrees = { counters: { fences: stored } }
    })
    const next = endRound(s, ({ request, playerIndex }, session) => {
      if (request.kind === 'farm-select') {
        return session.commitSelectionChoice(playerIndex, { edges: ['H-0-2', 'H-1-2', 'V-0-2', 'V-0-3'] })
      }
      const option = request.options?.find(o => !o.disabled && (o.sourceCard === id
        || (o.effectPreview?.kind === 'fenceReserve' && o.effectPreview.amount === 3)))
      return option && session.resolveChoice(playerIndex, option.value)
    })
    expect(next.state.round).toBe(8)
    const owner = next.state.players[0]!
    expect(owner.fenceSegments).toHaveLength(stored === 5 ? 4 : 0)
    expect(owner.resources.wood).toBe(0)
    expect(owner.cardStates.E074_AshTrees?.counters?.fences).toBe(2)
  })

  it('accepts no fence build other than exactly four fences', () => {
    const { s } = play(7)
    expect(() => startNextRound(s, { edges: ['H-2-1', 'H-2-2', 'H-3-1', 'H-3-2', 'V-2-1', 'V-2-3'] })).toThrow('Round-end command failed')
    expect(s.state.players[0]!.fenceSegments).toHaveLength(0)
    expect(goodsOf(ok(s.getState())).wood).toBe(10)
  })

  it('gives no discount to fences built on an action space', () => {
    const s = cardSession({ round: 3, reveal: ['fencing'] }, player => {
      player.occupationPlayed = [id]
      player.pastures = []
      player.resources.wood = 4
    })
    use(s, 'fencing')
    const built = ok(s.commitSelectionChoice(0, { edges: ['H-2-2', 'H-3-2', 'V-2-2', 'V-2-3'] }))
    expect(built.state.players[0]!.fenceSegments).toHaveLength(4)
    expect(goodsOf(built).wood).toBe(0)
  })

  it('returns the four fences to the supply when its owner does not build them', () => {
    const { s } = play(7)
    const next = startNextRound(s)
    expect(next.state.round).toBe(8)
    expect(next.state.players[0]!.fenceSegments).toHaveLength(0)
    expect(goodsOf(next).wood).toBe(10)
    s.withCtx(() => expect(getOwnOrdinaryFenceReserveCount(s.state.players[0]!)).toBe(15))
  })

  it('returns the four fences without a prompt when its owner cannot pay for them at round 8', () => {
    const { s } = play(7)
    s.state.players[0]!.resources.wood = 2
    s.loadState(s.state)
    const next = endRound(s)
    expect(next.state.round).toBe(8)
    expect(next.state.players[0]!.fenceSegments).toHaveLength(0)
    expect(goodsOf(next).wood).toBe(2)
    s.withCtx(() => expect(getOwnOrdinaryFenceReserveCount(s.state.players[0]!)).toBe(15))
  })

  it('builds the wood room at the start of round 10 paying 1 wood less', () => {
    const { s, r } = play(9)
    expect(scheduled(r, id)).toEqual([[10, {}]])
    const next = startNextRound(s, { rooms: [{ row: 0, col: 0 }] })
    expect(next.state.round).toBe(10)
    expect(next.state.players[0]!.roomTiles).toContainEqual({ row: 0, col: 0 })
    expect(goodsOf(next)).toMatchObject({ wood: 6, reed: 0 })
  })

  it('builds the room on its only legal tile without asking for the tile', () => {
    const { s } = play(9, player => { player.fields = [field(0, 0), field(1, 1)] })
    const { next, prompts } = acceptWithoutTilePrompt(s)
    expect(prompts).not.toContain('farm-select')
    expect(next.state.round).toBe(10)
    expect(next.state.players[0]!.roomTiles).toContainEqual({ row: 2, col: 1 })
    expect(goodsOf(next)).toMatchObject({ wood: 6, reed: 0 })
  })

  it('discards the room once the house is no longer wood', () => {
    const { s } = play(9)
    s.state.players[0]!.houseType = 'clay'
    s.loadState(s.state)
    const rooms = s.state.players[0]!.roomTiles.length
    const next = startNextRound(s, { rooms: [{ row: 0, col: 0 }] })
    expect(next.state.round).toBe(10)
    expect(next.state.players[0]!.roomTiles).toHaveLength(rooms)
    expect(goodsOf(next)).toMatchObject({ wood: 10, reed: 2 })
  })

  it('skips each item its owner has no pieces for', () => {
    const { r } = play(3, player => { player.supplyTokensConsumed = { stable: 4, fence: 12 } })
    expect(r.state.players[0]!.occupationPlayed).toContain(id)
    expect(scheduled(r, id)).toEqual([[10, {}]])
  })
})
