import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { setActiveWorkerCount, inactiveWorkersInSupply } from '../../shared/domain/player'
import { confirmTurns } from './_helpers/classic-fl'
import { chooseSupplyWorkerTurn } from './_helpers/supply-worker-turn'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { ok, goodsOf } from './_helpers/single-card-session'

const id = 'H022_SpeculoosBakery'

it.each(['reserve', 'decline', 'full', 'no grain'])('grain utilization %s', mode => {
  const session = mixedSession(6, (s, p) => {
    p.minorPlayed = [id]
    if (mode === 'full') setActiveWorkerCount(p, 5)
    s.actionSpaces.find(a => a.id === 'forest')!.takenBy.push({ playerId: p.id, workerId: '1' })
    p.resources.grain = mode === 'no grain' ? 0 : 2
    p.resources.vegetable = 1
    p.fields = [{ row: 0, col: 0, stacks: [] }]
  })
  let r = ok(session.takeAction(0, 'grain-utilization'))
  if (mode === 'reserve') r = ok(resolveNonSkipChoice(session, r))
  if (mode === 'decline') r = ok(resolveSkipChoice(session, r))
  const p = r.state.players[0]!
  const worker = p.workers.find(w => w.supplyUse?.sourceCard === id)
  expect(!!worker).toBe(mode === 'reserve')
  expect(goodsOf(r).grain).toBe(mode === 'no grain' ? 0 : mode === 'reserve' ? 1 : 2)
  expect(r.interaction).toMatchObject({ request: { kind: 'farm-select' } })
  if (!worker) return
  expect(worker.supplyUse?.status).toBe('reserved')
  expect(inactiveWorkersInSupply(p)).toHaveLength(2)
  r = ok(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 0, crop: 'grain' }] }))
  confirmTurns(session, r)
  confirmTurns(session, session.takeAction(1, 'day-laborer'))
  chooseSupplyWorkerTurn(session, id)
  const placed = ok(session.resolveChoice(0, 'grain-seeds'))
  expect(goodsOf(placed).grain).toBe(1)
  expect(placed.state.players[0]!.workers.find(w => w.id === worker.id)?.supplyUse?.status).toBe('temporary')
})
