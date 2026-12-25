import { expect, it } from 'vitest'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { markAllWorkersUsed, setActiveWorkerCount, inactiveWorkersInSupply } from '../../shared/domain/player'
import { reserveSupplyWorker } from '../../shared/domain/supply-workers'
import { ok } from './_helpers/single-card-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const id = 'F092_FamilyPlanner'

it.each(['all', 'middle', 'one left', 'late'])('independently reserves only available workers %s', mode => {
  const session = mixedSession(mode === 'late' ? 11 : 4, (_, p) => {
    p.occupationHand = [id]
    if (mode === 'one left') setActiveWorkerCount(p, 4)
  })
  let r = ok(playOccupation(session, id))
  const rounds = mode === 'late' ? [] : mode === 'one left' ? [8] : [8, 11, 14]
  for (const round of rounds) r = ok((mode === 'middle' && round !== 11 ? resolveSkipChoice : resolveNonSkipChoice)(session, r))
  const p = r.state.players[0]!
  const plan = p.cardStates[id]?.extraData?.schedule as { round: number; workerId: string }[] | undefined
  expect((plan ?? []).map(e => e.round)).toEqual(mode === 'middle' ? [11] : rounds)
  expect(inactiveWorkersInSupply(p)).toHaveLength(mode === 'late' ? 3 : mode === 'middle' ? 2 : 0)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it.each(['join', 'back', 'early', 'full'])('the exact reserved person resolves only at the right time %s', mode => {
  const session = mixedSession(5, (s, p) => {
    p.occupationPlayed = [id]
    if (mode !== 'full') {
      p.roomTiles.push({ row: 1, col: 1 })
      p.rooms++
    }
    const first = reserveSupplyWorker(p, id)!
    const later = reserveSupplyWorker(p, id)!
    p.cardStates[id] = { extraData: { schedule: [
      { workerId: first.id, round: mode === 'early' ? 7 : 6 }, { workerId: later.id, round: 9 },
    ] } }
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    expect(['join', 'back']).toContain(mode)
    const choice = i.request.options!.find(o => (o.labelKey === 'ui.interactionDecline') === (mode === 'back'))!
    return session.resolveChoice(i.playerIndex, choice.value)
  } })
  const p = r.state.players[0]!
  expect(p.workers[2]!.isActive).toBe(mode === 'join')
  expect(p.workers[2]!.isNewborn).toBe(false)
  expect(!!p.workers[2]!.supplyUse).toBe(mode === 'early')
  expect(p.workers[3]!.supplyUse?.status).toBe('reserved')
  expect(inactiveWorkersInSupply(p)).toHaveLength(['full', 'back'].includes(mode) ? 2 : 1)
})

it('cannot use the three reserved people for family growth even with a spare room', () => {
  const session = mixedSession(7, (state, p) => {
    p.occupationPlayed = [id]
    revealSpace(state, 'wish-children')
    p.roomTiles.push({ row: 1, col: 1 })
    p.rooms++
    const schedule = [8, 11, 14].map(round => ({ round, workerId: reserveSupplyWorker(p, id)!.id }))
    p.cardStates[id] = { extraData: { schedule } }
  })
  expect(session.takeAction(0, 'wish-children').ok).toBe(false)
  expect(session.state.players[0]!.workers.filter(w => w.supplyUse?.status === 'reserved')).toHaveLength(3)
})
