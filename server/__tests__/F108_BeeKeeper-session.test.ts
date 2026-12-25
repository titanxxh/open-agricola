import { afterEach, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-regression-session'
import { cardSession, disposeCardSessions, endRound, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it('F108 one free hive stable, no room for animals', () => {
  const id = 'F108_BeeKeeper'
  const s = cardSession({ round: 5 }, player => {
    player.pastures = []
    player.occupationHand = [id]
  })
  ok(playOccupation(s, id))
  expect(
    s.commitSelectionChoice(0, {
      stables: [
        { row: 0, col: 1 },
        { row: 0, col: 2 },
      ],
    }).ok,
  ).toBe(false)
  const r = ok(s.commitSelectionChoice(0, { stables: [{ row: 0, col: 1 }] }))
  expect(r.state.players[0]!.cardStates?.[id]?.extraData?.hive).toBe('0-1')
})

it.each([true, false])('F108 stable in pasture %s', hive => {
  const id = 'F108_BeeKeeper'
  const s = cardSession({ round: 5 }, (player, state) => {
    player.occupationPlayed = [id]
    player.cardStates = { [id]: { extraData: { hive: hive ? '0-1' : '0-2' } } }
    player.stableTiles = [
      { row: 0, col: 1 },
      { row: 0, col: 2 },
    ]
    player.pastures = [{ id: 'pasture-1', tiles: [{ row: 0, col: 1 }], animalCount: 0, animalType: null }]
    state.actionSpaces.find(x => x.id === 'sheep-market')!.resources.sheep = 1
  })
  const i = ok(s.takeAction(0, 'sheep-market')).interaction
  if (i.stateId !== 'wait' || i.request.kind !== 'animal-reorg') throw Error('no reorg')
  expect(i.request.zones.find(z => z.zoneType === 'pasture')?.capacity).toBe(hive ? 2 : 4)
  expect(i.request.zones.find(z => z.id === 'stable:0-2')?.capacity ?? 0).toBe(hive ? 1 : 0)
})

it.each([true, false])('F108 harvest food requires the marked stable to still stand (%s)', standing => {
  const id = 'F108_BeeKeeper'
  const session = cardSession({ round: 4 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 4
    player.occupationPlayed = [id]
    player.stableTiles = [{ row: 0, col: standing ? 1 : 2 }]
    player.cardStates = { [id]: { extraData: { hive: '0-1' } } }
  })
  expect(endRound(session).state.players[0]!.resources.food).toBe(Number(standing))
})
