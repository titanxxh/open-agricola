import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { playMinor } from './_helpers/card-regression-session'
import { goodsOf } from './_helpers/single-card-session'

const id = 'H052_Flagon'

it.each([0, 1, 2])('at most one retroactive reward for %i wells', count => {
  const session = mixedSession(10, (s, p) => {
    p.minorHand = [id]
    p.resources.clay = 1
    for (const cardId of ['Major_Well', 'Major_Well2'].slice(0, count)) {
      const seq = s.nextEventSeq++
      s.events.push({
        type: 'card.played', id: String(seq), seq, schemaVersion: 1, round: 4, phase: s.roundPhase,
        visibility: 'public', cardType: 'major', cardId, payment: { resources: { wood: 1, stone: 3 } },
      })
    }
  }, 3)
  const r = playMinor(session, id)
  expect([0, 1, 2].map(i => goodsOf(r, i).food)).toEqual(count ? [14, 11, 11] : [10, 10, 10])
})

it.each([0, 1])('later well rewards all seats even after a prior well, owner %i', seat => {
  const session = mixedSession(10, (s, p, q) => {
    s.players[seat]!.minorPlayed = [id]
    q.improvements = ['CWM062_BackyardWell']
    s.availableMajorImprovements = ['Major_Well']
    Object.assign(p.resources, { wood: 1, stone: 3 })
  }, 3)
  const r = playImprovement(session, 'Major_Well')
  expect([0, 1, 2].map(i => goodsOf(r, i).food)).toEqual(seat ? [11, 14, 11] : [14, 11, 11])
})
