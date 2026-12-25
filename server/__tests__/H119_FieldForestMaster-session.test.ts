import { afterEach, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([1, 0])('H119 unrestricted sow wood %i', wood => {
  const id = 'H119_FieldForestMaster'
  const s = cardSession({ round: 5 }, player => {
    player.pastures = []

    player.occupationPlayed = [id]
    player.cardStates = { [id]: { counters: { wood } } }
    player.resources.grain = 1
    player.fields = [{ row: 0, col: 2, stacks: [] }]
  })
  let r = ok(s.takeAction(0, 'grain-utilization'))
  if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice') accept(s, r)
  r = ok(s.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }] }))
  expect(r.state.players[0]!.resources.wood).toBe(wood)
  expect(r.state.players[0]!.cardStates![id]!.counters!.wood).toBe(0)
})
