import { afterEach, expect, it } from 'vitest'
import type { SessionResponse } from '../game/authoritative-session'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

const bonus = (r: SessionResponse, id: string, seat = 0) =>
  r
    .scores![seat]!.categories.find(c => c.key === 'cardBonusVp')
    ?.entries?.find(e => e.type === 'bonus' && e.cardId === id)?.score ?? 0

it('F031 enforces the animal zone limits', () => {
  const id = 'F031_Corral'
  const s = cardSession({ round: 12 }, (player, state) => {
    player.pastures = []

    player.minorPlayed = [id]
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
  expect(zones.length).toBe(2)
  const filled = (idx: number, n: number) => ({
    ...zones[idx]!,
    animalType: 'sheep',
    animalCount: n,
    animalCounts: { sheep: n },
  })
  expect(s.resolveChoice(0, 'confirm', { zones: [filled(0, 3)] }).ok).toBe(false)
  const other = zones[1]
  const r = ok(
    s.resolveChoice(0, 'confirm', {
      zones: [filled(0, 2), { ...other!, animalType: 'sheep', animalCount: 1, animalCounts: { sheep: 1 } }],
    }),
  )
  expect(bonus(r, id)).toBe(2)
})

it('F031 sown occupied tile stops scoring', () => {
  const id = 'F031_Corral'
  const s = cardSession({ round: 5 }, player => {
    player.pastures = []

    player.minorPlayed = [id]
    player.fields = [{ row: 1, col: 1, stacks: [] }]
    player.roomTiles = [
      { row: 1, col: 0 },
      { row: 2, col: 0 },
    ]
    player.resources.grain = 1
    player.resources.sheep = 1
    player.cardStates = {
      [id]: { extraData: { animalCountsByZone: { ['card:' + id + '@1-1']: { animalCounts: { sheep: 1 } } } } },
    }
  })
  expect(bonus(s.getState(), id)).toBe(1)
  let r = ok(s.takeAction(0, 'grain-utilization'))
  if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice') accept(s, r)
  r = ok(s.commitSelectionChoice(0, { crops: [{ row: 1, col: 1, crop: 'grain' }] }))
  expect(bonus(r, id)).toBe(0)
  expect(r.state.players[0]!.resources.sheep).toBe(1)
  expect(r.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'animal-reorg' } })
})

it('F031 rejects two species in one field but allows them in separate fields', () => {
  const id = 'F031_Corral'
  const session = cardSession({ round: 5 }, (player, state) => {
    player.pastures = []
    player.minorPlayed = [id]
    player.fields = [1, 2].map(row => ({ row, col: 1, stacks: [] }))
    player.resources.boar = 1
    player.houseAnimals = { '2-0': 'boar' }
    state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 1
  })
  const interaction = ok(session.takeAction(0, 'sheep-market')).interaction
  if (interaction.stateId !== 'wait' || interaction.request.kind !== 'animal-reorg') throw Error('no animal reorg')
  const fields = interaction.request.zones.filter(zone => zone.cardId === id)
  expect(fields).toHaveLength(2)
  const mixed = { ...fields[0]!, animalCount: 2, animalType: null, animalCounts: { sheep: 1, boar: 1 } }
  expect(session.resolveChoice(0, 'confirm', { zones: [mixed] }).ok).toBe(false)
  const response = ok(
    session.resolveChoice(0, 'confirm', {
      zones: [
        { ...fields[0]!, animalCount: 1, animalType: 'boar', animalCounts: { boar: 1 } },
        { ...fields[1]!, animalCount: 1, animalType: 'sheep', animalCounts: { sheep: 1 } },
      ],
    }),
  )
  expect(bonus(response, id)).toBe(2)
})
