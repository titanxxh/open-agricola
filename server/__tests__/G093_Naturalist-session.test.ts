import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { setActiveWorkerCount, inactiveWorkersInSupply } from '../../shared/domain/player'
import { confirmTurns } from './_helpers/classic-fl'
import { chooseSupplyWorkerTurn } from './_helpers/supply-worker-turn'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { ok, goodsOf } from './_helpers/single-card-session'

const id = 'G093_Naturalist'

it.each([4, 5, 6, 7, 8, 9, -1, 0])('reserve the worker at payment for field %i', n => {
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = [id]
    if (n < 0) setActiveWorkerCount(p, 5)
    p.resources.food = Number(n !== 0)
    s.actionSpaces.find(a => a.id === 'forest')!.takenBy.push({ playerId: p.id, workerId: '1' })
    p.fields = Array.from({ length: n <= 0 ? 4 : n - 1 }, (_, i) => ({
      row: Math.floor(i / 4), col: i % 4 + 1, stacks: [],
    }))
  })
  ok(session.takeAction(0, 'farmland'))
  let r = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } }))
  const take = n >= 5 && n <= 8
  if (take) r = ok(resolveNonSkipChoice(session, r))
  expect(goodsOf(r).food).toBe(Number(!take && n !== 0))
  const p = r.state.players[0]!
  const worker = p.workers.find(w => w.supplyUse?.sourceCard === id)
  expect(!!worker).toBe(take)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  if (!take) return
  expect(worker!.supplyUse?.status).toBe('reserved')
  expect(inactiveWorkersInSupply(p)).toHaveLength(2)
  confirmTurns(session, r)
  confirmTurns(session, session.takeAction(1, 'day-laborer'))
  chooseSupplyWorkerTurn(session, id)
  const placed = ok(session.resolveChoice(0, 'grain-seeds'))
  expect(goodsOf(placed).grain).toBe(1)
  expect(placed.state.players[0]!.workers.find(w => w.id === worker!.id)?.supplyUse?.status).toBe('temporary')
})
