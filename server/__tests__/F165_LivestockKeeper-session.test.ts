import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'

const id = 'F165_LivestockKeeper'

it.each([0, 1])('receives livestock with %i boar', boar => {
  const session = mixedSession(6, (_, p) => { p.occupationHand = [id]; p.resources.boar = boar })
  expect(playOccupation(session, id).state.players[0]!.resources).toMatchObject({ boar: 1, cattle: boar })
})

it.each(['horse', 'stack', 'poor', 'single'])('breed horse with %s', mode => {
  const session = mixedSession(4, (s, p) => {
    s.enableFarmersOfTheMoor = true
    p.occupationPlayed = mode === 'stack' ? [id, 'horse-bonus'] : [id]
    p.resources.food = mode === 'poor' ? 4 : 10
    p.resources.fuel = 5
    p.resources.horse = mode === 'single' ? 1 : 2
    p.pastures = [{ id: 'p1', tiles: [1, 2, 3].map(col => ({ row: 0, col })), animalType: 'horse', animalCount: p.resources.horse }]
    for (const q of s.players) { q.resources.fuel = 5; markAllWorkersUsed(s, q) }
  })
  loadTestCardImpls(session, { 'horse-bonus': { effect: { id: 'horse-bonus',
    computeBreedOffspringCount: (_s, _p, a, count) => a === 'horse' ? count + 1 : undefined,
  } } })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => i.request.kind === 'heating'
    ? session.resolveChoice(i.playerIndex, 'confirm', { fuelUsed: i.request.required, woodToFuel: 0 })
    : resolveNonSkipChoice(session, session.getState()) })
  const p = r.state.players[0]!
  expect(p.resources.horse).toBe(mode === 'single' ? 1 : mode === 'poor' ? 3 : mode === 'stack' ? 5 : 4)
  expect(p.resources.food).toBe(mode === 'poor' ? 0 : mode === 'single' ? 6 : 5)
})
