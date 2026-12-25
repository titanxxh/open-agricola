import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { ok, goodsOf } from './_helpers/single-card-session'
import { setActiveWorkerCount } from '../../shared/domain/player'

const id = 'H101_ChurchWarden'

it.each([[5, 4], [8, 3], [11, 2], [13, 1], [14, 0]])('round %i gives %i wood', (round, wood) => {
  const session = mixedSession(round, (_, p) => { p.occupationHand = [id] })
  expect(goodsOf(playOccupation(session, id)).wood).toBe(wood)
})

it.each(['recalled', 'linked', 'previous round'])('scores five placements across four people %s', mode => {
  const session = mixedSession(14, (s, p, q) => {
    p.occupationPlayed = [id]
    setActiveWorkerCount(q, 4)
    for (let i = 0; i < 5; i++) {
      const seq = s.nextEventSeq++
      s.events.push({
        schemaVersion: 1, type: 'actionSpace.useStarted', round: i === 0 && mode === 'previous round' ? 13 : 14,
        phase: s.roundPhase, visibility: 'public', actorPlayerId: q.id, seq, id: String(seq), useId: 'turn' + i,
        spaceId: 'forest', workPhase: true, accumulation: {}, newPlacement: i < 4 || mode !== 'linked',
        personUse: { workerId: q.workers[i % 4]!.id, placementOrdinal: i + 1 },
      })
    }
  })
  const r = ok(session.takeAction(0, 'day-laborer'))
  expect(bonusScore(r, id, 1)).toBe(mode === 'recalled' ? 3 : 0)
  expect(bonusScore(r, id)).toBe(0)
})
