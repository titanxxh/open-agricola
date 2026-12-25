import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { setActiveWorkerCount } from '../../shared/domain/player'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { bonusPointsOn, goodsOf, ok } from './_helpers/single-card-session'

const id = 'F029_Birthstone'

it.each([0, 1, 2, 3])('retroactive for one promoted and one newborn with %i stone', stone => {
  const session = mixedSession(9, (s, p, q) => {
    p.minorHand = [id]
    setActiveWorkerCount(p, 4)
    p.workers[3]!.isNewborn = true
    p.resources.stone = stone
    for (const [playerId, workerId, round] of [[p.id, p.workers[2]!.id, 9], [p.id, p.workers[0]!.id, 8], [q.id, q.workers[0]!.id, 9]] as const) {
      const seq = s.nextEventSeq++
      s.events.push({ schemaVersion: 1, seq, id: String(seq), visibility: 'public', phase: s.roundPhase,
        type: 'worker.promoted', round, playerId, workerId, from: 'newborn', to: 'adult' })
    }
  })
  let r = ok(playMinor(session, id))
  const count = Math.min(2, stone)
  for (let i = 0; i < count; i++) r = ok(resolveNonSkipChoice(session, r))
  expect(goodsOf(r).stone).toBe(stone - count)
  expect(bonusPointsOn(r, id)).toBe(count)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it.each([true, false])('pay after growth %s', take => {
  const session = mixedSession(14, (_, p) => {
    p.minorPlayed = [id]
    p.resources.stone = 1
  })
  const r = ok((take ? resolveNonSkipChoice : resolveSkipChoice)(session, session.takeAction(0, 'urgent-wish-children')))
  expect(goodsOf(r).stone).toBe(Number(!take))
  expect(bonusPointsOn(r, id)).toBe(Number(take))
})
