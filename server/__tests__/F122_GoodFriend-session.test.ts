import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { flOptions } from './_helpers/classic-fl'
import { goodsOf } from './_helpers/single-card-session'

const id = 'F122_GoodFriend'

it('stocks eight resources', () => {
  const session = mixedSession(2, (_, p) => { p.occupationHand = [id] })
  expect(playOccupation(session, id).state.players[0]!.cardStates[id]?.counters).toMatchObject({ wood: 3, clay: 2, stone: 2, reed: 1 })
})

it.each(['two', 'empty', 'self', 'major'])('matching payment %s', mode => {
  const session = mixedSession(6, (s, p, q) => {
    const owner = mode === 'self' ? p : q
    owner.occupationPlayed = [id]
    owner.cardStates[id] = { counters: mode === 'empty' ? { clay: 1 } : { wood: 3, reed: 1, clay: 2 } }
    p.minorPlayed = ['F041_Timetable']
    p.cardStates.F041_Timetable = { counters: { reed: 1 } }
    p.minorHand = ['A051_DriftNetBoat']
    p.resources.wood = 1
    s.availableMajorImprovements = ['Major_Fireplace1']
    if (mode === 'major') p.resources.clay = 2
  })
  let r = session.takeAction(0, 'major-improvement')
  if (mode === 'major') r = session.resolveChoice(0, 'Major_Fireplace1')
  if (mode === 'two') {
    if (r.interaction.request.kind === 'confirm-player-switch') r = confirmPlayerSwitch(session)
    expect(r.interaction).toMatchObject({ playerIndex: 1 })
    expect(flOptions(r).filter(o => o.value !== '__skip__')).toHaveLength(2)
    r = resolveNonSkipChoice(session, r)
    if (r.interaction.request.kind === 'confirm-player-switch') r = confirmPlayerSwitch(session)
  }
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  const p = goodsOf(r, 1)
  expect(p.wood + p.reed + p.clay).toBe(Number(mode === 'two'))
})
