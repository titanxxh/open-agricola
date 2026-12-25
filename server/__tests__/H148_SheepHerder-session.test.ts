import { afterEach, expect, it } from 'vitest'
import { getUsedFarmyardTileKeys } from '../../shared/domain/farmyard-usage'
import { playOccupation } from './_helpers/card-regression-session'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it('H148 enforces the animal zone limits', () => {
  const id = 'H148_SheepHerder'
  const s = cardSession({ round: 12 }, (player, state) => {
    player.pastures = []

    player.occupationPlayed = [id]
    player.roomTiles = [
      { row: 1, col: 0 },
      { row: 2, col: 0 },
    ]
    player.fields = [
      { row: 1, col: 1, stacks: [] },
      { row: 2, col: 1, stacks: [] },
      { row: 0, col: 1, stacks: [] },
      { row: 0, col: 0, stacks: [{ kind: 'grain', remaining: 1 }] },
    ]
    state.actionSpaces.find(x => x.id === 'sheep-market')!.resources.sheep = 3
  })
  const i = ok(s.takeAction(0, 'sheep-market')).interaction
  if (i.stateId !== 'wait' || i.request.kind !== 'animal-reorg') throw Error('no animal reorg')
  const zones = i.request.zones.filter(z => z.cardId === id)
  expect(zones.length).toBe(9)
  const filled = (idx: number, n: number) => ({
    ...zones[idx]!,
    animalType: 'sheep',
    animalCount: n,
    animalCounts: { sheep: n },
  })
  expect(s.resolveChoice(0, 'confirm', { zones: [filled(0, 3)] }).ok).toBe(false)

  expect(zones[0]).toMatchObject({ allowedAnimalType: 'sheep', countsFarmyardSpaceAsUnused: true })
  expect(s.resolveChoice(0, 'confirm', { zones: [filled(0, 1), filled(1, 2)] }).ok).toBe(false)
  const other = i.request.zones.find(z => z.zoneType === 'house')
  const r = ok(
    s.resolveChoice(0, 'confirm', {
      zones: [filled(0, 2), { ...other!, animalType: 'sheep', animalCount: 1, animalCounts: { sheep: 1 } }],
    }),
  )
  expect(getUsedFarmyardTileKeys(r.state.players[0]!).size).toBe(6)
})

it('H148 free stable is limited to one', () => {
  const id = 'H148_SheepHerder'
  const s = cardSession({ round: 5 }, player => {
    player.pastures = []
    player.occupationHand = [id]
  })
  accept(s, ok(playOccupation(s, id)))
  expect(
    s.commitSelectionChoice(0, {
      stables: [
        { row: 0, col: 1 },
        { row: 0, col: 2 },
      ],
    }).ok,
  ).toBe(false)
  const r = ok(s.commitSelectionChoice(0, { stables: [{ row: 0, col: 1 }] }))
  expect(r.state.players[0]!.stableTiles).toEqual([{ row: 0, col: 1 }])
  expect(r.state.players[0]!.resources.wood).toBe(0)
})
