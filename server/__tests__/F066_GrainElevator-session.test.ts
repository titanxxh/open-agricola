import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { ok } from './_helpers/single-card-session'

const id = 'F066_GrainElevator'

it.each([0, 1])('grain seeds with elevator at seat %i', seat => {
  const session = mixedSession(2, state => {
    state.players[seat]!.minorPlayed = [id]
    state.players[seat]!.cardStates[id] = { counters: { grain: 1 } }
  })
  let r = session.takeAction(0, 'grain-seeds')
  while (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'confirm-player-switch')
    r = confirmPlayerSwitch(session)
  ok(r)
  expect(r.state.players.map(p => p.resources.grain)).toEqual([seat ? 1 : 2, 0])
  expect(r.state.players[seat]!.cardStates[id]?.counters?.grain ?? 0).toBe(0)
  expect(r.state.players[1 - seat]!.cardStates[id]).toBeUndefined()
})

it.each([[1, 0], [2, 0], [2, 1]])('preparation cap at %i players starting with %i', (count, grain) => {
  const session = mixedSession(2, (state, p) => {
    p.minorPlayed = [id]
    p.cardStates[id] = { counters: { grain } }
    for (const q of state.players) markAllWorkersUsed(state, q)
  }, count)
  const r = autoAdvanceRoundEnd(session)
  expect(r.state.round).toBe(3)
  expect(r.state.players[0]!.cardStates[id]?.counters?.grain ?? 0).toBe(count - 1)
})
