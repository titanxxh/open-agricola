import { afterEach, expect, it } from 'vitest'
import { setWorkersAtHome } from '../../shared/domain/player'
import { sessionOptions } from './_helpers/card-regression-session'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([1, 2, 3])('G152 most recent with %i people', n => {
  const s = cardSession({ round: 5 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    state.roundActionOrder[4] = 'western-quarry'
    state.actionSpaces.find(x => x.id === 'western-quarry')!.resources.stone = 1
    player.occupationPlayed = ['G152_EagerStudent']
    player.occupationHand = ['F139_MasterCook']
    setWorkersAtHome(state, player, n === 2 ? 2 : 1)
    if (n === 3) state.currentPlayerIndex = 1
    if (n === 3) player.guests = [{ id: 'guest:1', sourceCardId: 'CI073_Guest', round: 5 }]
  })
  if (n === 3) {
    ok(s.takeAction(1, 'forest'))
    ok(s.resolveChoice(1, 'confirm'))
  }
  let r = n === 3 ? s.getState() : ok(s.takeAction(0, 'western-quarry'))
  if (n === 3) {
    r = accept(s, r)
    r = ok(s.resolveChoice(0, sessionOptions(r).find(o => o.value.includes('western-quarry'))!.value))
  }
  expect(sessionOptions(r).some(o => o.value === '__skip__')).toBe(n === 1)
  if (n === 1) {
    r = accept(s, r)
    if (!r.state.players[0]!.occupationPlayed.includes('F139_MasterCook')) r = ok(s.resolveChoice(0, 'F139_MasterCook'))
    expect(r.state.players[0]!.resources.food).toBe(11)
  }
})
