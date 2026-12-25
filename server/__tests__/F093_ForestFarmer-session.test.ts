import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { goodsOf } from './_helpers/single-card-session'

const id = 'F093_ForestFarmer'

it.each([[2, 3], [0, 3], [2, 0]])('work ends once with %i wood and %i uses', (wood, uses) => {
  const session = mixedSession(2, (state, p, q) => {
    p.occupationPlayed = [id]
    p.resources.wood = wood
    p.cardStates[id] = { counters: { uses } }
    state.actionSpaces.find(s => s.id === 'farmland')!.takenBy = [{ playerId: p.id, workerId: p.workers[0]!.id }]
    markAllWorkersUsed(state, p)
    markAllWorkersUsed(state, q)
  })
  let offered = 0
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    offered++
    const option = i.request.options!.find(o => o.labelKey === 'actions.day-laborer.name')
    expect(option, JSON.stringify(i.request.options?.map(o => o.labelKey))).toBeDefined()
    return session.resolveChoice(0, option!.value)
  } })
  const spent = Number(wood > 0 && uses > 0)
  expect(offered).toBe(spent)
  expect(r.state.round).toBe(3)
  expect(goodsOf(r)).toMatchObject({ wood: wood - spent, food: 10 + spent * 2 })
  expect(r.state.players[0]!.cardStates[id]?.counters?.uses).toBe(uses - spent)
})
