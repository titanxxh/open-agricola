import { afterEach, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, ok, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([4, 5, 9])('F163 assigned sheep %i', count => {
  const id = 'F163_Workaholic'
  const s = cardSession({ round: 5 }, (player, state) => {
    player.occupationPlayed = [id]
    player.cardStates = { [id]: { counters: { wood: 5, clay: 4, stone: 3 } } }
    player.stableTiles = [
      { row: 0, col: 1 },
      { row: 0, col: 2 },
    ]
    player.pastures = [
      {
        id: 'pasture-1',
        tiles: [
          { row: 0, col: 1 },
          { row: 0, col: 2 },
        ],
        animalCount: 0,
        animalType: null,
      },
    ]
    state.actionSpaces.find(x => x.id === 'sheep-market')!.resources.sheep = count
  })
  const i = ok(s.takeAction(0, 'sheep-market')).interaction
  if (i.stateId !== 'wait' || i.request.kind !== 'animal-reorg') throw Error('no reorg')
  const r = ok(s.resolveChoice(0, 'confirm', { zones: i.request.zones }))
  expect(r.state.players[0]!.resources).toMatchObject({
    sheep: count,
    wood: count >= 5 ? 5 : 0,
    clay: count >= 7 ? 4 : 0,
    stone: count >= 9 ? 3 : 0,
  })
})

it('F163 birth takes total from four to five', () => {
  const id = 'F163_Workaholic'
  const s = cardSession({ round: 4 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = [id]
    player.cardStates = { [id]: { counters: { wood: 5, clay: 4, stone: 3 } } }
    player.pastures = [
      { id: 'pasture-1', tiles: [1, 2, 3].map(col => ({ row: 0, col })), animalCount: 4, animalType: 'sheep' },
    ]
    player.resources.sheep = 4
  })
  const r = endRound(s)
  expect(r.state.players[0]!.resources).toMatchObject({ sheep: 5, wood: 5 })
})
