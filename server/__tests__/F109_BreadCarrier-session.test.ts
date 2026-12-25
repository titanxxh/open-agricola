import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation, playImprovement } from './_helpers/card-play-lifecycle'

const id = 'F109_BreadCarrier'

it.each(['returned', 'none', 'last'])('on play past oven %s', mode => {
  const session = mixedSession(mode === 'last' ? 14 : 11, (s, p, q) => {
    p.occupationHand = [id]
    if (mode === 'none') return
    const seq = s.nextEventSeq++
    s.events.push({
      type: 'card.played', id: String(seq), seq, schemaVersion: 1, round: 4, phase: s.roundPhase,
      visibility: 'public', cardType: 'major', cardId: 'Major_ClayOven', actorPlayerId: q.id,
      payment: { resources: { clay: 3, stone: 1 } },
    })
    expect(q.improvements).not.toContain('Major_ClayOven')
  })
  const r = playOccupation(session, id)
  const entries = r.state.futureMeeples.filter(e => e.cardId === id)
  expect(entries.map(e => e.round)).toEqual(mode === 'returned' ? [12, 13, 14] : [])
  for (const entry of entries) expect(entry.resources).toEqual({ food: 1 })
})

it.each([true, false])('another player buys an oven, already used %s', used => {
  const session = mixedSession(12, (s, p, q) => {
    q.occupationPlayed = [id]
    q.cardStates[id] = { flagged: used }
    s.availableMajorImprovements = ['Major_ClayOven']
    Object.assign(p.resources, { clay: 3, stone: 1 })
  })
  const r = playImprovement(session, 'Major_ClayOven')
  const entries = r.state.futureMeeples.filter(e => e.cardId === id)
  expect(entries.map(e => e.round)).toEqual(used ? [] : [13, 14])
  expect(entries.every(e => e.playerId === r.state.players[1]!.id)).toBe(true)
  expect(r.state.players[1]!.cardStates[id]?.flagged).toBe(true)
})
