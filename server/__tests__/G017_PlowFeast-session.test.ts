import { afterEach, expect, it } from 'vitest'
import { playMinor } from './_helpers/card-regression-session'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([1, 2])('G017 owner declines, opponent with %i food', food => {
  const id = 'G017_PlowFeast'
  const s = cardSession({ round: 5 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = ['F139_MasterCook', 'G107_FarmOverseer', 'H105_SceneryPainter']
    player.minorHand = [id]
    state.players[1]!.resources.food = food
  })
  ok(playMinor(s, id))
  let r = ok(s.resolveChoice(0, '__skip__'))
  if (food === 2) {
    if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'confirm-player-switch')
      r = ok(s.resolveChoice(0, 'confirm'))
    accept(s, r)
    r = ok(s.commitSelectionChoice(1, { tile: { row: 0, col: 2 } }))
  }
  expect(r.state.players[1]!.resources.food).toBe(food === 2 ? 0 : 1)
  expect(r.state.players[1]!.fields.length).toBe(food === 2 ? 1 : 0)
  expect(r.state.actionSpaces.find(x => x.id === 'grain-seeds')!.resources.food).toBe(food === 2 ? 1 : 0)
})
