import { afterEach, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([5, 6])('F083 breeding round %i', round => {
  const s = cardSession({ round }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = ['F083_Ram']
    player.resources.sheep = 1
    player.pastures = [{ id: 'pasture-1', tiles: [{ row: 0, col: 1 }], animalType: 'sheep', animalCount: 1 }]
  })
  expect(s.getState().scores![0]!.categories.find(c => c.key === 'sheeps')?.quantity).toBe(2)
  const r = endRound(s)
  expect(r.state.players[0]!.resources.sheep).toBe(round === 6 ? 2 : 1)
})

it.each([true, false])('F083 no food pledged %s', pledged => {
  const id = 'F083_Ram'
  const s = cardSession({ round: 4 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = [id]
    if (pledged) player.cardStates = { [id]: { pledge: { sourceCardId: 'CWM039_Pawnbroker' } } }
    player.resources.food = 0
  })
  const p = endRound(s).state.players[0]!
  expect(p.minorPlayed.includes(id)).toBe(pledged)
  expect(p.resources.begging).toBe(pledged ? 5 : 4)
})
