import { markAllWorkersUsed } from '../../shared/domain/player'
import { afterEach, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { cardSession, disposeCardSessions, offers, ok, pick, stock } from './_helpers/single-card-session'
import { playOccupation, restoreSession } from './_helpers/card-play-lifecycle'

afterEach(disposeCardSessions)

const exchangeThree = (session: GameSession, resource: 'vegetable' | 'wood') => {
  const opened = ok(session.takeAnytimeAction(0, 'exchange'))
  const recipe = offers(opened).find(entry => entry.paid?.[resource])
  expect(recipe, JSON.stringify(opened.interaction)).toBeDefined()
  return ok(session.resolveChoice(0, `bulk:${recipe!.value.split(':')[1]}=3`))
}

const available = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.options?.filter(option => !option.disabled).map(option => option.value)
  : []

it('adds the newly affordable Supply Boat branch and restores it from a snapshot', () => {
  const session = cardSession({}, (player, state) => {
    player.minorPlayed = ['D073_SupplyBoat']
    player.resources.vegetable = 3
    stock(state, 'fishing', { food: 1 })
  })
  const before = ok(session.takeAction(0, 'fishing'))
  expect(offers(before).some(entry => entry.gained?.vegetable)).toBe(false)
  const after = exchangeThree(session, 'vegetable')
  expect(after.state.players[0]!.resources.food).toBe(4)
  expect(offers(after).some(entry => entry.gained?.vegetable)).toBe(true)
  const restored = restoreSession(session)
  try {
    expect(available(restored.getState())).toEqual(available(after))
    const result = pick(restored, restored.getState(), { gained: { vegetable: 1 } })
    expect(result.state.players[0]!.resources).toMatchObject({ food: 1, vegetable: 1 })
  } finally { restored.dispose() }
  expect(ok(session.undoStep()).interaction).toMatchObject({ promptKey: 'ui.interactionExchangeChoice' })
  expect(available(ok(session.undoStep()))).toEqual(available(before))
})

it('rejects stale Polymorph Master branches while retaining the affordable exchange and skip', () => {
  const card = 'G164_PolymorphMaster'
  const session = cardSession({ moor: true }, player => {
    player.occupationHand = [card]
    player.resources.wood = 4
  })
  const before = playOccupation(session, card)
  const branch = (wood: number) => offers(before).find(entry => entry.paid?.wood === wood)!.value
  expect(available(before)).toContain(branch(4))
  const after = exchangeThree(session, 'wood')
  expect(after.state.players[0]!.resources.wood).toBe(1)
  expect(available(after)).toEqual([branch(1), '__skip__'])
  expect(session.resolveChoice(0, branch(4)).ok).toBe(false)
  expect(pick(session, after, { paid: { wood: 1 } }).state.players[0]!.resources.sheep).toBe(1)
})

it('refreshes the repeatable New Purchase menu and keeps the done option after buying', () => {
  const session = cardSession({ round: 3 }, (player, state) => {
    player.minorPlayed = ['B070_NewPurchase']
    Object.assign(player.resources, { food: 3, vegetable: 3 })
    for (const current of state.players) markAllWorkersUsed(state, current)
  })
  const prompt = ok(session.performRoundEnd())
  const before = ok(session.resolveChoice(0, offers(prompt).find(entry => entry.value !== '__skip__')!.value))
  expect(offers(before).some(entry => entry.gained?.grain), JSON.stringify(before.interaction)).toBe(true)
  expect(offers(before).some(entry => entry.gained?.vegetable)).toBe(false)
  const after = exchangeThree(session, 'vegetable')
  const vegetable = offers(after).find(entry => entry.gained?.vegetable)
  expect(vegetable).toBeDefined()
  const next = ok(session.resolveChoice(0, vegetable!.value))
  expect(available(next)).toContain('__done__')
  expect(offers(next).some(entry => entry.gained?.grain)).toBe(true)
  expect(available(next)).not.toContain(vegetable!.value)
})

it('still allows declining an optional menu after spending all its wood', () => {
  const card = 'G164_PolymorphMaster'
  const session = cardSession({ moor: true }, player => {
    player.occupationHand = [card]
    player.resources.wood = 3
  })
  playOccupation(session, card)
  const after = exchangeThree(session, 'wood')
  expect(available(after)).toEqual(['__skip__'])
  expect(ok(session.resolveChoice(0, '__skip__')).state.players[0]!.resources).toMatchObject({ wood: 0, sheep: 0 })
})
