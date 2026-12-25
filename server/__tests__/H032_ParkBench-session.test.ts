import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { offers, ok } from './_helpers/single-card-session'
import { getFarmyardSpaceStates } from '../../shared/domain/farmyard-space-states'
import { getPlowableTiles } from '../../shared/actions/effects/plow'
import { countUnusedFarmyardSpaces, getUsedFarmyardTileKeys } from '../../shared/domain/farm'

const id = 'H032_ParkBench'
const tiles = Array.from({ length: 13 }, (_, i) => ({ row: Math.floor((i + 0) / 5), col: i % 5 })).filter(t => t.col > 0)
const start = (fields: number, seed = 0) => mixedSession(6, (s, p) => {
  s.rngTick = seed
  p.minorHand = [id]
  p.resources.wood = 1
  p.fields = tiles.slice(0, fields).map(tile => ({ ...tile, stacks: [] }))
})

it('blocks one random unused space', () => {
  const picked = new Set<string>()
  for (let seed = 0; seed < 8; seed++) {
    const session = start(3, seed)
    const before = session.withCtx(() => countUnusedFarmyardSpaces(session.state.players[0]!))
    const used = session.withCtx(() => getUsedFarmyardTileKeys(session.state.players[0]!))
    const r = ok(playImprovement(session, id))
    const p = r.state.players[0]!
    const [bench] = getFarmyardSpaceStates(p)
    expect(bench).toMatchObject({ sourceCardId: id, resources: { wood: 1 }, blocksPlacement: true })
    expect(used.has(bench!.spaceKey)).toBe(false)
    expect(p.resources.wood).toBe(0)
    session.withCtx(() => {
      expect(countUnusedFarmyardSpaces(p)).toBe(before - 1)
      expect(getPlowableTiles(p).some(tile => `${tile.row}-${tile.col}` === bench!.spaceKey)).toBe(false)
    })
    expect(session.canUndoAction?.(0) ?? false).toBe(false)
    picked.add(bench!.spaceKey)
  }
  expect(picked.size).toBeGreaterThan(1)
})

it.each([[5, true], [6, false]])('with two rooms and %i fields it can be played: %s', (fields, playable) => {
  const r = start(fields).takeAction(0, 'major-improvement')
  expect(r.state.players[0]!.minorPlayed.includes(id) || offers(r).some(offer => offer.value === id)).toBe(playable)
})
