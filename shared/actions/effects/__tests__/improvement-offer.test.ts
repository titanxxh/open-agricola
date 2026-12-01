import { requireActiveCardRegistry } from '../../../cards/active-registry'
import { installOfficialCardRegistry } from '../../../cards/__tests__/card-environment'

installOfficialCardRegistry()

import { describe, expect, it } from 'vitest'
import type { ActionExecutionContext } from '../../../contract/types'
import { createInitialState, emptyResources } from '../../../session/state-bootstrap'
import { improvementAction } from '../improvement'

const setup = (): ActionExecutionContext => {
  const state = createInitialState(4242, { playerCount: 2 })
  for (const player of state.players) {
    player.resources = { ...emptyResources }
    player.minorHand = []
    player.minorPlayed = []
    player.improvements = []
    player.occupationPlayed = []
  }
  state.availableMajorImprovements = []
  const player = state.players[0]!
  player.minorHand = ['A050_MilkJug']
  return { state, player, actionContext: { types: ['minor'] } }
}

describe('improvement purchase opportunity', () => {
  it('retains an eligible hand minor without granting an unaffordable purchase', () => {
    const context = setup()
    context.sourceCard = 'A096_TaskArtisan'
    const before = JSON.stringify(context.state)

    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(true)
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(false)
    expect(JSON.stringify(context.state)).toBe(before)

    context.player.resources.clay = 1
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(true)
    const result = improvementAction.execute(context)
    if (result.type !== 'request' || result.request.kind !== 'choice') throw new Error('Expected improvement choices')
    expect(result.request.options.map(option => option.value)).toEqual(['A050_MilkJug'])
    expect(context.player.resources.clay).toBe(1)
    expect(context.player.minorPlayed).toEqual([])
  })

  it('does not offer a minor owned only by the other player', () => {
    const context = setup()
    context.player.minorHand = []
    context.state.players[1]!.minorHand = ['A050_MilkJug']

    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(false)
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(false)
  })

  it('requires the printed occupations even when the minor has no resource cost', () => {
    const context = setup()
    context.player.minorHand = ['E024_Ambition']
    context.player.occupationPlayed = ['A096_TaskArtisan']

    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(false)
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(false)

    context.player.occupationPlayed.push('B070_NewPurchase')
    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(true)
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(true)
  })

  it('preserves the allowed purchase restriction for a hand minor', () => {
    const context = setup()
    context.params = { allowedPurchases: ['A053_Claypipe'] }

    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(false)

    context.params = { allowedPurchases: ['A050_MilkJug'] }
    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(true)
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(false)
  })

  it('only offers Wooden Shed through a true major improvement action in a wooden house', () => {
    const context = setup()
    context.player.minorHand = ['A010_WoodenShed']

    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(false)

    context.actionContext = { types: ['major'] }
    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(true)
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(false)

    context.params = { trueAction: false }
    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(false)
    context.params = undefined
    context.actionContext = { types: ['major'], trueAction: false }
    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(false)

    context.actionContext = { types: ['major'] }
    context.player.houseType = 'clay'
    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(false)
  })

  it('offers the Blueprint major candidate without bypassing supply, action or purchase restrictions', () => {
    const context = setup()
    context.player.minorHand = []
    context.player.minorPlayed = ['C027_Blueprint']
    context.state.availableMajorImprovements = ['Major_Joinery']

    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(true)
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(false)

    context.params = { allowedPurchases: ['Major_Pottery'] }
    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(false)
    context.params = { allowedPurchases: ['Major_Joinery'] }
    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(true)

    context.actionContext = { types: ['minor'], trueAction: false }
    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(false)
    context.actionContext = { types: ['minor'] }
    context.params = { allowedPurchases: ['Major_Joinery'], trueAction: false }
    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(false)
    context.params = { allowedPurchases: ['Major_Joinery'] }
    context.state.availableMajorImprovements = []
    expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(false)

    context.state.availableMajorImprovements = ['Major_Joinery']
    context.player.resources.wood = 2
    context.player.resources.stone = 1
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(true)
    const result = improvementAction.execute(context)
    if (result.type !== 'request' || result.request.kind !== 'choice') throw new Error('Expected improvement choices')
    expect(result.request.options.map(option => option.value)).toEqual(['Major_Joinery'])
    expect(context.player.resources.wood).toBe(2)
    expect(context.player.resources.stone).toBe(1)
  })
})

describe('improvement choice policy', () => {
  function reserveFoodFor(cardId: string) {
    const context = setup()
    const source = 'test-improvement-reserve'
    context.state.players[1]!.occupationPlayed = [source]
    requireActiveCardRegistry('improvement offer test').loadImpl(source, { listeners: [{
      id: source, cardIds: [source], scope: 'opponent', actions: ['improvement'], phases: ['isDoable'],
      handler: ({ choice }) => choice === cardId ? { reserveResources: { food: 1 } } : undefined,
    }] })
    return context
  }

  it('checks the exact price with the reserve for a card-granted improvement and rechecks a submitted choice', () => {
    const target = 'Major_Well'
    const context = reserveFoodFor(target)
    context.state.availableMajorImprovements = [target]
    context.player.minorHand = []
    context.sourceCard = 'test-granted-improvement'
    context.actionContext = { types: ['major'], exactCost: { food: 1 }, minimumResourcesPaid: { food: 1 } }
    context.player.resources.food = 2

    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(true)
    expect(improvementAction.execute(context)).toMatchObject({ type: 'request', request: { options: [{ value: target }] } })
    expect(improvementAction.resolveChoice!(context, target)).toMatchObject({ type: 'ok' })

    context.player.resources.food = 1
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(false)
    expect(improvementAction.execute(context).type).toBe('fail')
    expect(improvementAction.resolveChoice!(context, target).type).toBe('fail')
    expect(context.player.resources.food).toBe(1)

    context.actionContext = { types: ['major'], exactCost: {}, minimumResourcesPaid: { food: 1 } }
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(false)
    context.actionContext = { types: ['major'], exactCost: {} }
    expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(true)
  })

  it('uses the granting action flag for candidate vetoes at offer, execution and submission', () => {
    const context = setup()
    const target = 'A050_MilkJug'
    context.player.resources.clay = 1
    const source = 'test-veto-ordinary-improvement'
    context.state.players[1]!.occupationPlayed = [source]
    requireActiveCardRegistry('improvement offer test').loadImpl(source, { listeners: [{
      id: source, cardIds: [source], scope: 'opponent', actions: ['improvement'], phases: ['isDoable'],
      handler: ({ choice, trueAction }) => choice === target && trueAction ? { doable: false } : undefined,
    }] })

    for (const flagSource of ['ordinary', 'params', 'actionContext']) {
      const granted = flagSource !== 'ordinary'
      context.params = flagSource === 'params' ? { trueAction: false } : {}
      context.actionContext = { types: ['minor'], ...(flagSource === 'actionContext' ? { trueAction: false } : {}) }
      expect(improvementAction.canBeOfferedByPlayer!(context.state, context.player, context)).toBe(granted)
      expect(improvementAction.canBeExecutedByPlayer(context.state, context.player, context)).toBe(granted)
      expect(improvementAction.execute(context).type === 'request').toBe(granted)
      expect(improvementAction.resolveChoice!(context, target).type === 'ok').toBe(granted)
    }
  })

  it('applies the same reserve to majors injected into a minor improvement action', () => {
    const target = 'Major_Joinery'
    const context = reserveFoodFor(target)
    context.player.minorPlayed = ['C027_Blueprint']
    context.state.availableMajorImprovements = [target]
    context.player.minorHand = ['B007_Wage']
    Object.assign(context.player.resources, { wood: 2, stone: 1 })
    const options = () => {
      const result = improvementAction.execute(context)
      if (result.type !== 'request' || result.request.kind !== 'choice') throw new Error('Expected improvements')
      return result.request.options.map(option => option.value)
    }
    expect(options()).toEqual(['B007_Wage'])
    expect(improvementAction.resolveChoice!(context, target).type).toBe('fail')
    context.player.resources.food = 1
    expect(options()).toEqual(['B007_Wage', target])
    expect(improvementAction.resolveChoice!(context, target).type).toBe('ok')
  })
})
