import { setActiveWorkerCount } from '../../shared/domain/player'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { chooseSupplyWorkerTurn } from './_helpers/supply-worker-turn'
import { isCardFlagged } from '../../shared/cards/helpers/card-state'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H003_Keg'

it.each([false, true])('two purchases this round %s', second => {
  const session = mixedSession(6, (s, p, q) => {
    p.minorHand = [id]
    p.resources.wood = q.resources.wood = 1
    s.availableMajorImprovements = []
  })
  let r = confirmTurns(session, playMinor(session, id))
  expect(r.state.players[1]!.minorHand).toContain(id)
  r = session.takeAction(1, second ? 'major-improvement' : 'grain-seeds')
  if (second && sessionOptions(r).some(o => o.value === id)) r = session.resolveChoice(1, id)
  if (second) expect(r.state.players[0]!.minorHand).toContain(id)
  confirmTurns(session, r)
  chooseSupplyWorkerTurn(session, id)
  r = confirmTurns(session, session.resolveChoice(0, 'forest'))
  expect(isCardFlagged(r.state.players[0]!, id)).toBe(true)
  if (second) {
    chooseSupplyWorkerTurn(session, id)
    r = confirmTurns(session, session.resolveChoice(1, 'clay-pit'))
    expect(isCardFlagged(r.state.players[1]!, id)).toBe(true)
  }
  expect(r.interaction.stateId).toBe('idle')
  expect(r.state.players.map(p => p.workers.filter(w => w.isActive).length)).toEqual([2, 2])
})

it('passes the Keg without offering a nonexistent sixth person in round 14', () => {
  const session = mixedSession(14, (s, p) => {
    p.minorHand = [id]
    p.resources.wood = 1
    setActiveWorkerCount(p, 5)
    s.availableMajorImprovements = []
  })
  const played = confirmTurns(session, playMinor(session, id))
  expect(played.state.players[1]!.minorHand).toContain(id)
  expect(goodsOf(played).wood).toBe(0)
  const next = confirmTurns(session, session.takeAction(1, 'grain-seeds'))
  expect(next.interaction.stateId).toBe('idle')
  expect(next.state.currentPlayerIndex).toBe(0)
  expect(isCardFlagged(next.state.players[0]!, id)).toBe(false)
  const normal = session.takeAction(0, 'forest')
  ok(normal)
  expect(normal.state.players[0]!.workers.filter(w => w.isActive)).toHaveLength(5)
})
