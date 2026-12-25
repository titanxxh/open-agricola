import { afterEach, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([true, false])('G025 private reap and breed %s', take => {
  const s = cardSession({ round: 10 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = ['G025_Runestone']
    player.fields = [{ row: 0, col: 3, stacks: [{ kind: 'grain', remaining: 2 }] }]
    player.resources.sheep = 2
    player.pastures = [
      {
        id: 'pasture-1',
        tiles: [
          { row: 0, col: 1 },
          { row: 0, col: 2 },
        ],
        animalCount: 2,
        animalType: 'sheep',
      },
    ]
  })
  const r = endRound(s, i =>
    i.request.kind === 'choice'
      ? s.resolveChoice(0, take ? i.request.options!.find(o => o.value !== '__skip__')!.value : '__skip__')
      : undefined,
  )
  expect(r.state.players[0]!.resources).toMatchObject({ grain: Number(take), sheep: 2 + Number(take), food: 12 })
  expect(r.state.round).toBe(11)
})

it('G025 with only one crop and no breedable animals', () => {
  const s = cardSession({ round: 12 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = ['G025_Runestone']
    player.fields = [{ row: 0, col: 3, stacks: [{ kind: 'grain', remaining: 2 }] }]
  })
  const r = endRound(s, i =>
    i.request.kind === 'choice'
      ? s.resolveChoice(0, i.request.options!.find(o => o.value !== '__skip__')!.value)
      : undefined,
  )
  expect(r.state.players[0]!.resources.grain).toBe(1)
  expect(r.state.round).toBe(13)
})
