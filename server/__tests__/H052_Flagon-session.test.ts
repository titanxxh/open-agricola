import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { playMinor } from './_helpers/card-regression-session'
import { goodsOf } from './_helpers/single-card-session'
import { finishRound, option, turn, type Answer } from './_helpers/whole-round'

const id = 'H052_Flagon'
const WELL = 'Major_Well'
const choose = (value: string): Answer => ({ playerIndex }, session) => session.resolveChoice(playerIndex, value)

it.each([
  { returned: false, standing: false, rewarded: false },
  { returned: true, standing: false, rewarded: true },
  { returned: false, standing: true, rewarded: true },
  { returned: true, standing: true, rewarded: true },
])('at most one retroactive reward, well returned $returned, another in play $standing', ({ returned, standing, rewarded }) => {
  const session = mixedSession(10, (s, p, q) => {
    s.currentPlayerIndex = returned ? 1 : 0
    s.players.forEach((seat, index) => { seat.startPlayer = index === s.currentPlayerIndex })
    s.availableMajorImprovements = [WELL]
    p.minorHand = [id]
    p.resources.clay = 1
    q.minorHand = ['G015_UndergroundShed']
    Object.assign(q.resources, { wood: 2, stone: 3 })
    if (standing) s.players[2]!.improvements = ['CWM062_BackyardWell']
  }, 3)
  if (returned) {
    turn(session, 1, 'major-improvement', choose(WELL))
    expect(session.state.players[1]!.improvements).toContain(WELL)
    turn(session, 2, 'day-laborer')
    turn(session, 0, 'fishing')
    turn(session, 1, 'meeting-place', option('actions.improvement.name'), choose('__skip__'))
    expect(session.state.players[1]!.improvements).not.toContain(WELL)
    finishRound(session)
    turn(session, 1, 'day-laborer')
    turn(session, 2, 'fishing')
  }
  const r = playMinor(session, id)
  expect(r.state.players[0]!.minorPlayed).toContain(id)
  expect(r.state.events.flatMap(event => event.type === 'resource.moved' && event.sourceCardId === id && event.to.kind === 'player'
    ? [[event.to.playerId, event.resources.food]] : [])).toEqual(rewarded ? [['p1', 4], ['p2', 1], ['p3', 1]] : [])
})

it.each([0, 1])('later well rewards all seats even after a prior well, owner %i', seat => {
  const session = mixedSession(10, (s, p, q) => {
    s.players[seat]!.minorPlayed = [id]
    q.improvements = ['CWM062_BackyardWell']
    s.availableMajorImprovements = [WELL]
    Object.assign(p.resources, { wood: 1, stone: 3 })
  }, 3)
  const r = playImprovement(session, WELL)
  expect([0, 1, 2].map(i => goodsOf(r, i).food)).toEqual(seat ? [11, 14, 11] : [14, 11, 11])
})
