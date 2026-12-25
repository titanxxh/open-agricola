import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { ok } from './_helpers/single-card-session'

const id = 'G086_Paleontologist'

it.each([[4, 12], [10, 6], [13, 4], [14, 2]])('before printed harvest in round %i holds %i animals', (round, cap) => {
  const session = mixedSession(round, (s, p) => {
    p.occupationPlayed = [id]
    Object.assign(s.actionSpaces.find(a => a.id === 'sheep-market')!.resources, { sheep: 1, boar: 1, cattle: 1 })
  })
  const r = ok(session.takeAction(0, 'sheep-market'))
  if (r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'animal-reorg') throw Error('expected reorganization')
  const zone = r.interaction.request.zones.find(z => z.cardId === id)
  expect(zone?.capacity).toBe(cap)
  if (cap >= 3) {
    const done = ok(session.resolveChoice(0, 'confirm', { zones: [
      { ...zone, animalCount: 3, animalCounts: { sheep: 1, boar: 1, cattle: 1 } },
    ] }))
    expect(done.state.players[0]!.cardStates[id]!.extraData!.animalCounts).toMatchObject({ sheep: 1, boar: 1, cattle: 1 })
  }
})

it.each([13, 14])('loses two places on entering harvest %i before feeding', round => {
  const session = mixedSession(round, (s, p) => {
    p.occupationPlayed = [id]
    const sheep = round === 13 ? 4 : 2
    p.resources.sheep = sheep
    p.cardStates[id] = { extraData: { animalCounts: { sheep } } }
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  })
  const r = ok(session.performRoundEnd())
  if (r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'animal-reorg') throw Error(JSON.stringify(r.interaction).slice(0, 300))
  expect(r.state.roundPhase).toBe('harvest')
  expect(r.interaction.request.zones.find(z => z.cardId === id)?.capacity ?? 0).toBe(round === 13 ? 2 : 0)
})
