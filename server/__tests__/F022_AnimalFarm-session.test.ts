import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { chooseSupplyWorkerTurn } from './_helpers/supply-worker-turn'
import { isCardFlagged } from '../../shared/cards/helpers/card-state'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F022_AnimalFarm'

it.each([false, true])('last sheep and a target %s', target => {
  const session = mixedSession(6, (s, p, q) => {
    p.minorPlayed = [id]
    s.currentPlayerIndex = 1
    p.resources.sheep = 1
    p.houseAnimals = { '2-0': 'sheep' }
    if (!target) for (const space of s.actionSpaces) {
      if (space.id !== 'forest') space.takenBy = [{ playerId: q.id, workerId: '2' }]
    }
  })
  let r = confirmTurns(session, session.takeAction(1, 'forest'))
  if (target) {
    chooseSupplyWorkerTurn(session, id)
    r = session.resolveChoice(0, 'clay-pit')
    ok(r)
    expect(r.state.actionSpaces.find(a => a.id === 'clay-pit')!.takenBy[0]?.workerId).toBe('3')
    expect(r.state.players[0]!.houseAnimals).toEqual({})
  }
  expect(goodsOf(r).sheep).toBe(Number(!target))
  expect(isCardFlagged(r.state.players[0]!, id)).toBe(target)
})

it('one animal type cannot buy', () => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    Object.assign(p.resources, { wood: 1, sheep: 1 })
  })
  expect(playMinor(session, id).state.players[0]!.minorHand).toContain(id)
})
