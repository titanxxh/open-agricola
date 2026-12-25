import { afterEach, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([4, 5])('H083 owner free, visitor has %i food before feeding', food => {
  const s = cardSession({ round: 4 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = ['H083_BreedingBull']
    state.players[1]!.resources.food = food
    for (const p of state.players) {
      p.resources.cattle = 1
      p.pastures = [{ id: 'pasture-1', tiles: [{ row: 0, col: 1 }], animalCount: 1, animalType: 'cattle' }]
    }
  })
  const r = endRound(s, i =>
    i.request.kind === 'choice'
      ? s.resolveChoice(i.playerIndex, i.request.options!.find(o => o.value !== '__skip__')!.value)
      : undefined,
  )
  expect(r.state.players.map(p => p.resources.cattle)).toEqual([2, food === 5 ? 2 : 1])
  expect(r.state.players.map(p => p.resources.food)).toEqual([food === 5 ? 9 : 8, 0])
})

it('H083 visitor can decline a payable trade', () => {
  const s = cardSession({ round: 4 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = ['H083_BreedingBull']
    const p = state.players[1]!
    p.resources.cattle = 1
    p.pastures = [{ id: 'pasture-1', tiles: [{ row: 0, col: 1 }], animalCount: 1, animalType: 'cattle' }]
  })
  let skipped = 0
  const r = endRound(s, i => {
    if (i.request.kind !== 'choice') return
    expect(i.playerIndex).toBe(1)
    skipped++
    return s.resolveChoice(1, '__skip__')
  })
  expect(skipped).toBe(1)
  expect(r.state.players.map(p => p.resources.cattle)).toEqual([0, 1])
  expect(r.state.players.map(p => p.resources.food)).toEqual([8, 8])
})
