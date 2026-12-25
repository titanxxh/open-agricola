import { expect, it } from 'vitest'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { endRound, goodsOf, ok, settle } from './_helpers/single-card-session'
import { setActiveWorkerCount, setWorkersAtHome, workersAvailable } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'

const id = 'F067_GardenersBothy'
const start = (owned = true) => mixedSession(5, (s, p) => {
  if (owned) p.minorPlayed = [id]
  setActiveWorkerCount(p, 3)
  setWorkersAtHome(s, p, 3)
  revealSpace(s, 'cultivation')
})
const finish = (session: GameSession, first: SessionResponse, move: boolean) => {
  let r = first
  let moved = false
  while (r.interaction.stateId === 'wait') {
    const { request, playerIndex, sourceCard } = r.interaction
    if (request.kind === 'confirm-next-player') r = settle(session, ok(session.resolveChoice(playerIndex, 'confirm')))
    else if (request.kind === 'farm-select' && request.farm.farmType === 'plow') {
      r = ok(session.commitSelectionChoice(playerIndex, { tile: request.farm.selectableTiles[0]! }))
    } else {
      const own = request.options?.some(option => option.sourceCard === id) || sourceCard === id
      if (own) moved = true
      const option = own && move ? request.options!.find(o => o.value !== '__skip__')! : request.options!.find(o => o.value === '__skip__') ?? request.options![0]!
      r = settle(session, ok(session.resolveChoice(playerIndex, option.value)))
    }
  }
  return { r, moved }
}

it('moves each Person used on either space to the card until they return home', () => {
  const session = start()
  let { r } = finish(session, ok(session.takeAction(0, 'farmland')), true)
  expect(goodsOf(r).grain).toBe(1)
  expect(r.state.actionSpaces.find(a => a.id === 'farmland')!.takenBy).toEqual([])
  expect(workersAvailable(r.state, r.state.players[0]!)).toBe(2)
  r = settle(session, ok(session.takeAction(1, 'farmland')))
  finish(session, r, false)
  session.state.players[0]!.resources.grain = 0
  ;({ r } = finish(session, ok(session.takeAction(0, 'cultivation')), true))
  expect(goodsOf(r).vegetable).toBe(1)
  expect(workersAvailable(r.state, r.state.players[0]!)).toBe(1)
  r = endRound(session)
  expect(workersAvailable(r.state, r.state.players[0]!)).toBe(3)
})

it('leaves the Person in place when declined', () => {
  const session = start()
  const { r, moved } = finish(session, ok(session.takeAction(0, 'farmland')), false)
  expect(moved).toBe(true)
  expect(goodsOf(r).grain).toBe(0)
  expect(r.state.actionSpaces.find(a => a.id === 'farmland')!.takenBy).toHaveLength(1)
})

it.each([['day-laborer', true], ['farmland', false]])('is not offered on %s (owned %s)', (space, owned) => {
  const session = start(owned)
  expect(finish(session, ok(session.takeAction(0, space)), true).moved).toBe(false)
})
