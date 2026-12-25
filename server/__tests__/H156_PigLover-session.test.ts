import { createWorkSession } from './_helpers/session-fixtures'
import { playMinor } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H156_PigLover'

it.each(['skip', 'buy', 'no food', 'small'])('pasture gain with %s', mode => {
  const session = mixedSession(4, (_, p) => {
    p.occupationHand = [id]
    if (mode === 'no food') p.resources.food = 0
    p.pastures = (mode === 'small' ? [1] : [1, 2, 3]).map((size, row) => ({
      id: String(row), tiles: Array.from({ length: size }, (_, i) => ({ row, col: 4 - i })), animalType: null, animalCount: 0,
    }))
    p.stableTiles = [{ row: 0, col: 4 }]
  })
  let r = playOccupation(session, id)
  if (mode === 'buy') r = resolveNonSkipChoice(session, r)
  else if (mode !== 'no food') r = resolveSkipChoice(session, r)
  ok(r)
  expect(goodsOf(r)).toMatchObject({
    food: mode === 'no food' ? 0 : mode === 'buy' ? 8 : 10,
    grain: Number(mode === 'buy'), boar: mode === 'small' ? 0 : 2,
  })
})

it('skips grain and counts only the large pasture after M039', ({ onTestFinished }) => {
  const session = createWorkSession({
    seed: 2228,
    options: { playerCount: 2, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
    configure(s) {
      const p = s.players[0]!
      p.farmTerrain = []
      p.minorHand = ['M039_SpecialPasture']
      p.occupationHand = [id]
      Object.assign(p.resources, { wood: 2, food: 5 })
      p.pastures = [{ id: 'old', tiles: [{ row: 0, col: 1 }, { row: 0, col: 2 }], animalType: null, animalCount: 0 }]
      p.fenceSegments = ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-3'].map(edge =>
        ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: p.id } }))
    },
  })
  onTestFinished(() => session.dispose())
  expect(playMinor(session, 'M039_SpecialPasture').ok).toBe(true)
  const r = session.commitSelectionChoice(0, { edges: ['H-2-4', 'H-3-4', 'V-2-4', 'V-2-5'], palisadeEdges: [] })
  ok(r)
  expect(r.state.players[0]!.pastures).toHaveLength(2)
  confirmTurns(session, r)
  confirmTurns(session, session.takeAction(1, 'day-laborer'))
  const result = resolveSkipChoice(session, playOccupation(session, id))
  ok(result)
  expect(goodsOf(result)).toMatchObject({ boar: 1, food: 5, grain: 0 })
})
