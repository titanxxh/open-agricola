import { afterEach, expect, it } from 'vitest'
import { workersAvailable } from '../../shared/domain/player'
import { cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it('F139 replace turn while retaining both family members', () => {
  const id = 'F139_MasterCook'
  const s = cardSession({ round: 5 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12
    player.occupationPlayed = [id]
  })
  const r = ok(s.takeAnytimeAction(0, id))
  expect(r.state.players[0]!.resources.food).toBe(14)
  expect(workersAvailable(r.state, r.state.players[0]!)).toBe(2)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(s.takeAnytimeAction(0, id).ok).toBe(false)
})

it('F139 cannot skip the second placement even when unused', () => {
  const id = 'F139_MasterCook'
  const session = cardSession({}, player => {
    player.occupationPlayed = [id]
  })
  ok(session.takeAction(0, 'forest'))
  ok(session.resolveChoice(1, 'confirm'))
  ok(session.takeAction(1, 'clay-pit'))
  ok(session.resolveChoice(0, 'confirm'))
  const response = session.takeAnytimeAction(0, id)
  expect(response.ok).toBe(false)
  expect(response.state.players[0]!.resources.food).toBe(0)
})
