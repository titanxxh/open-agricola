import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState } from '../../shared/contract/types'
import type { CardListenerRegistration } from '../../shared/cards/card-listeners'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { readCardResourceStats } from '../../shared/cards/helpers/card-state'
import { readWorkPhaseTally } from '../../shared/cards/helpers/work-phase-tally'
import { setActiveWorkerCount, setWorkersAtHome } from '../../shared/domain/player'
import { createWorkSession, forkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { orderReactionsManually } from './_helpers/trigger-select'

const GAIN = 'TEST_AfterGain'
const OPTIONAL = 'TEST_AfterOptional'
const PAY = 'TEST_AfterPay'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const work = (configure: (state: GameState) => void) => {
  const session = createWorkSession({ seed: 2039, configure: state => {
    state.round = 5
    for (const player of state.players) Object.assign(player.resources, { wood: 0, clay: 0, stone: 0, food: 5 })
    for (const space of state.actionSpaces) space.takenBy = []
    state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 3
    configure(state)
  } })
  sessions.push(session)
  return session
}
const forestAfter = (id: string, flow: NonNullable<ReturnType<CardListenerRegistration['handler']>>['flow']): CardListenerRegistration => ({
  id, cardIds: [id], actionSpaces: ['forest'], phases: ['after'], handler: () => ({ sourceCard: id, flow }),
})
const register = (session: GameSession, registrations: CardListenerRegistration[], owner = 0) => {
  const player = session.state.players[owner]!
  for (const registration of registrations) {
    for (const cardId of registration.cardIds ?? []) if (!player.minorPlayed.includes(cardId)) player.minorPlayed.push(cardId)
  }
  session.withCtx(() => registrations.forEach(registration => requireActiveCardRegistry('reaction auto-resolve test').registerListener(registration)))
}
const ownReactions = (session: GameSession) => register(session, [
  forestAfter(GAIN, { type: 'leaf', actionId: 'gain', params: { food: 1 } }),
  forestAfter(OPTIONAL, { type: 'leaf', actionId: 'gain', optional: true, params: { clay: 1 } }),
])

const waiting = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait') throw new Error(`expected a waiting interaction, got ${response.interaction.stateId}`)
  return response.interaction
}
const values = (response: SessionResponse) => waiting(response).request.options?.map(option => option.value) ?? []
const passDisabled = (response: SessionResponse) =>
  waiting(response).request.options?.find(option => option.value === '__pass__')?.disabled === true
const choose = (session: GameSession, response: SessionResponse, value: string) => {
  expect(values(response)).toContain(value)
  const next = session.resolveChoice(waiting(response).playerIndex, value)
  expect(next.ok, next.error).toBe(true)
  return next
}
const triggered = (response: SessionResponse, cards: string[]) => response.state.events
  .filter(event => event.type === 'card.triggered' && cards.includes(event.sourceCardId ?? ''))
  .map(event => event.sourceCardId)

describe('L1–L2: one owner’s after reactions', () => {
  it.each(['immediatelyAfter', 'after'] as const)('offers the sole applicable %s effect once and rechecks dormant siblings after accepting', phase => {
    const session = work(orderReactionsManually)
    register(session, [
      { ...forestAfter(OPTIONAL, { type: 'leaf', actionId: 'gain', optional: true, params: { clay: 1 } }), phases: [phase] },
      { id: GAIN, cardIds: [GAIN], actionSpaces: ['forest'], phases: [phase], handler: ({ player }) => {
        if (!player.resources.clay) return
        return { sourceCard: GAIN, flow: { type: 'leaf', actionId: 'gain', params: { food: 1 } } }
      } },
    ])
    const offer = session.takeAction(0, 'forest')
    expect(waiting(offer)).toMatchObject({ sourceCard: OPTIONAL, request: { kind: 'choice' } })
    expect(values(offer)).toContain('__skip__')
    const accepted = choose(session, offer, values(offer).find(value => value !== '__skip__')!)
    expect(waiting(accepted).request.kind).toBe('confirm-next-player')
    expect(accepted.state.players[0]!.resources).toMatchObject({ food: 6, clay: 1 })
    expect(triggered(accepted, [OPTIONAL, GAIN])).toEqual([OPTIONAL, GAIN])
    expect(session.undoAction().ok).toBe(true)
    const repeated = session.takeAction(0, 'forest')
    const skipped = choose(session, repeated, '__skip__')
    expect(skipped.state.players[0]!.resources).toMatchObject({ food: 5, clay: 0 })
    expect(triggered(skipped, [OPTIONAL, GAIN])).toEqual([])
  })

  it.each(['immediatelyAfter', 'after'] as const)('asks for the order once an anytime action wakes a second %s effect', phase => {
    const session = work(() => {})
    register(session, [
      { ...forestAfter(OPTIONAL, { type: 'leaf', actionId: 'gain', optional: true, params: { clay: 1 } }), phases: [phase] },
      { id: PAY, cardIds: [PAY], actionSpaces: ['forest'], phases: [phase], handler: ({ player }) => player.resources.reed
        ? { sourceCard: PAY, flow: { type: 'leaf', actionId: 'gain', optional: true, params: { food: 1 } } } : undefined },
      { id: `${GAIN}-reed`, cardIds: [GAIN], actions: ['anytime'], phases: ['anytime'], handler: () => ({
        sourceCard: GAIN, flow: { type: 'leaf', actionId: 'gain', sourceCard: GAIN, params: { reed: 1 } },
      }) },
    ])
    const offer = session.takeAction(0, 'forest')
    expect(waiting(offer)).toMatchObject({ sourceCard: OPTIONAL, request: { kind: 'choice' } })
    const woken = session.takeAnytimeAction(0, `${GAIN}-reed`)
    expect(waiting(woken).request.kind).toBe('select-trigger')
    expect(values(woken)).toEqual([OPTIONAL, PAY, '__pass__'])
    const passed = choose(session, woken, '__pass__')
    expect(waiting(passed).request.kind).toBe('confirm-next-player')
    expect(passed.state.players[0]!.resources).toMatchObject({ clay: 0, reed: 1, food: 5 })
  })

  it.each(['immediatelyAfter', 'after'] as const)('answers a saved %s ordering menu that holds one effect', phase => {
    const dormant: CardListenerRegistration = { id: GAIN, cardIds: [GAIN], actionSpaces: ['forest'], phases: [phase], handler: () => undefined }
    const optional = (requiresExplicitChoice?: true): CardListenerRegistration => ({
      ...forestAfter(OPTIONAL, { type: 'seq', optional: true, requiresExplicitChoice, children: [{ type: 'leaf', actionId: 'gain', params: { clay: 1 } }] }),
      phases: [phase],
    })
    const session = work(() => {})
    register(session, [optional(true), dormant])
    const menu = session.takeAction(0, 'forest')
    expect(waiting(menu).request.kind).toBe('select-trigger')
    expect(values(menu)).toEqual([OPTIONAL, '__pass__'])
    const restore = () => {
      const restored = forkSession(session, fork => register(fork, [optional(), dormant]))
      sessions.push(restored)
      return restored
    }
    const accepting = restore()
    const offer = choose(accepting, accepting.getState(), OPTIONAL)
    expect(waiting(offer)).toMatchObject({ sourceCard: OPTIONAL, request: { kind: 'choice' } })
    const accepted = choose(accepting, offer, values(offer).find(value => value !== '__skip__')!)
    expect(waiting(accepted).request.kind).toBe('confirm-next-player')
    expect(accepted.state.players[0]!.resources.clay).toBe(1)
    const passing = restore()
    const passed = choose(passing, passing.getState(), '__pass__')
    expect(waiting(passed).request.kind).toBe('confirm-next-player')
    expect(passed.state.players[0]!.resources.clay).toBe(0)
  })

  it('keeps a temporarily unaffordable source visible alongside the enabled one', () => {
    const session = work(() => {})
    register(session, [
      forestAfter(OPTIONAL, { type: 'leaf', actionId: 'gain', optional: true, params: { food: 1 } }),
      forestAfter(PAY, { type: 'leaf', actionId: 'pay', optional: true, params: { cost: { food: 6 } } }),
    ])
    const response = session.takeAction(0, 'forest')
    expect(waiting(response).request.kind).toBe('select-trigger')
    expect(values(response)).toEqual([OPTIONAL, PAY, '__pass__'])
    expect(waiting(response).request.options?.find(option => option.value === PAY)?.disabled).toBe(true)
  })

  it('L1 on: the independent gain settles at once; the optional reaction keeps [card, Pass]', () => {
    const session = work(() => {})
    ownReactions(session)
    let response = session.takeAction(0, 'forest')
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 3, food: 6, clay: 0 })
    expect(values(response)).toEqual([OPTIONAL, '__pass__'])
    expect(passDisabled(response)).toBe(false)
    expect(readCardResourceStats(response.state.players[0]!, GAIN).used).toBe(1)
    response = choose(session, response, '__pass__')
    expect(response.state.players[0]!.resources.clay).toBe(0)
    expect(waiting(response).request.kind).toBe('confirm-next-player')
  })

  it.each([GAIN, OPTIONAL])('L2 off: the owner orders both, starting with %s', first => {
    const session = work(orderReactionsManually)
    ownReactions(session)
    let response = session.takeAction(0, 'forest')
    const selector = structuredClone(response.interaction)
    expect(values(response)).toEqual([GAIN, OPTIONAL, '__pass__'])
    expect(passDisabled(response)).toBe(true)
    response = choose(session, response, first)
    if (first === GAIN) {
      expect(values(response)).toEqual([OPTIONAL, '__pass__'])
      response = choose(session, response, OPTIONAL)
    }
    expect(waiting(response).sourceCard).toBe(OPTIONAL)
    response = choose(session, response, values(response).find(value => value !== '__skip__')!)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 6, clay: 1 })
    expect(triggered(response, [GAIN, OPTIONAL])).toEqual(first === GAIN ? [GAIN, OPTIONAL] : [OPTIONAL, GAIN])
    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    const redone = session.takeAction(0, 'forest')
    expect(redone.interaction).toEqual(selector)
  })
})

describe('a sole optional fee followed by an action', () => {
  const plow = 'B017_ForestPlow'
  const studies = 'B028_ForestryStudies'
  const occupations = ['A125_Priest', 'A098_StableArchitect']
  const forest = (minorPlayed: string[], occupationPlayed: string[], hand = occupations) => work(state => {
    const player = state.players[0]!
    player.minorPlayed = minorPlayed
    player.occupationPlayed = occupationPlayed
    player.occupationHand = [...hand]
  })

  it.each([
    { card: plow, dormant: 'B140_FarmyardWorker' },
    { card: plow, dormant: 'F163_Workaholic' },
    { card: studies, dormant: 'B035_HookKnife', minor: true },
    { card: studies, dormant: 'B154_SheepKeeper', hand: [...occupations, 'A110_Roughcaster'] },
  ])('offers $card once when $dormant is dormant', ({ card, dormant, minor, hand = occupations }) => {
    const session = minor ? forest([card, dormant], [], hand) : forest([card], [dormant], hand)
    const offer = session.takeAction(0, 'forest')
    expect(waiting(offer)).toMatchObject({ sourceCard: card, request: { kind: 'choice' } })
    const [accept, skip] = waiting(offer).request.options!
    expect(skip!.value).toBe('__skip__')
    expect(accept!.descriptionPreview).toMatchObject({
      kind: 'group', operator: 'sequence', parts: [
        { kind: 'action', effectPreview: { kind: 'resourceMovement', resources: { wood: 2 }, to: { kind: 'actionSpace', spaceId: 'forest' } } },
        { kind: 'action', labelKey: card === plow ? 'actions.plow.name' : 'actions.lessons.name' },
      ],
    })
    expect(offer.state.players[0]!.resources.wood).toBe(3)
    const restored = forkSession(session)
    sessions.push(restored)
    const skipped = choose(session, offer, '__skip__')
    expect(waiting(skipped).request.kind).toBe('confirm-next-player')
    expect(skipped.state.players[0]!.resources.wood).toBe(3)
    expect(readCardResourceStats(skipped.state.players[0]!, card)?.used ?? 0).toBe(0)
    expect(triggered(skipped, [card, dormant])).toEqual([])

    const pending = choose(restored, restored.getState(), accept!.value)
    expect(pending.state.players[0]!.resources.wood).toBe(1)
    expect(pending.state.actionSpaces.find(space => space.id === 'forest')!.resources.wood).toBe(2)
    if (card === plow) {
      expect(waiting(pending).request).toMatchObject({ kind: 'farm-select', farm: { farmType: 'plow' } })
      const done = restored.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })
      expect(waiting(done).request.kind).toBe('confirm-next-player')
      expect(done.state.players[0]!.fields).toHaveLength(1)
    } else {
      expect(values(pending)).toEqual(expect.arrayContaining(hand))
      const done = choose(restored, pending, occupations[0]!)
      expect(done.state.players[0]!.occupationPlayed).toContain(occupations[0])
      expect(done.state.players[0]!.resources.food).toBe(5)
    }
    expect(readCardResourceStats(restored.state.players[0]!, card)?.used).toBe(1)
    const undo = restored.undoAction()
    expect(undo.ok, undo.error).toBe(true)
    expect(undo.state.players[0]!.resources.wood).toBe(0)
    expect(undo.state.actionSpaces.find(space => space.id === 'forest')!.resources.wood).toBe(3)
  })

  it('keeps ordering and Pass when both actions are available', () => {
    const session = forest([plow, studies], [])
    const order = session.takeAction(0, 'forest')
    expect(waiting(order).request.kind).toBe('select-trigger')
    expect(values(order)).toEqual([plow, studies, '__pass__'])
    expect(choose(session, order, '__pass__').state.players[0]!.resources.wood).toBe(3)
  })

  it('keeps the selector when the second step has its own optional decision', () => {
    const session = work(state => { state.players[0]!.minorPlayed = ['B035_HookKnife'] })
    register(session, [forestAfter(OPTIONAL, { type: 'seq', optional: true, children: [
      { type: 'leaf', actionId: 'pay', params: { food: 1 } },
      { type: 'leaf', actionId: 'plow', optional: true },
    ] })])
    const order = session.takeAction(0, 'forest')
    expect(waiting(order).request.kind).toBe('select-trigger')
    expect(values(order)).toEqual([OPTIONAL, '__pass__'])
    expect(choose(session, order, '__pass__').state.players[0]!.resources.food).toBe(5)
  })

  it('confirms a payment and plow together, then asks for the tile', () => {
    const session = work(state => { state.players[0]!.minorPlayed = ['B035_HookKnife'] })
    register(session, [forestAfter(OPTIONAL, { type: 'seq', optional: true, children: [
      { type: 'leaf', actionId: 'pay', params: { food: 1 } },
      { type: 'leaf', actionId: 'plow' },
    ] })])
    const offer = session.takeAction(0, 'forest')
    expect(waiting(offer)).toMatchObject({ sourceCard: OPTIONAL, request: { kind: 'choice' } })
    expect(waiting(offer).request.options![0]!.descriptionPreview).toMatchObject({
      kind: 'group', operator: 'sequence', parts: [
        { effectPreview: { kind: 'payment', resourcesPaid: { food: 1 } } },
        { labelKey: 'actions.plow.name' },
      ],
    })
    const pending = choose(session, offer, values(offer)[0]!)
    expect(waiting(pending).request).toMatchObject({ kind: 'farm-select', farm: { farmType: 'plow' } })
    expect(pending.state.players[0]!.resources.food).toBe(4)
  })
})

describe('L3–L4: reactions owned by another player', () => {
  const quarry = (configure: (state: GameState) => void) => work(state => {
    state.actionSpaces.find(space => space.id === 'eastern-quarry')!.resources.stone = 4
    state.players[1]!.minorPlayed = ['B079_Corf']
    revealRoundSpaces(state, 'eastern-quarry')
    configure(state)
  })

  it('L3 on: the owner’s independent reaction settles in the actor’s command, with no handoff', () => {
    const session = quarry(() => {})
    const response = session.takeAction(0, 'eastern-quarry')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.stone).toBe(4)
    expect(response.state.players[1]!.resources.stone).toBe(1)
    expect(waiting(response)).toMatchObject({ playerIndex: 0, request: { kind: 'confirm-next-player' } })
    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.state.players[1]!.resources.stone).toBe(0)
  })

  it('L4 owner off: two of the owner’s reactions hand over to the owner, whatever the actor’s setting', () => {
    const opponent = 'TEST_OpponentFood'
    const session = quarry(state => {
      state.players[1]!.preferences = { autoResolveIndependentReactions: false }
    })
    register(session, [{
      id: opponent, cardIds: [opponent], actions: ['collect'], phases: ['after'], scope: 'opponent',
      handler: () => ({ sourceCard: opponent, flow: { type: 'leaf', actionId: 'gain', params: { food: 1 } } }),
    }], 1)
    let response = session.takeAction(0, 'eastern-quarry')
    expect(waiting(response)).toMatchObject({ request: { kind: 'confirm-player-switch' } })
    response = session.resolveChoice(waiting(response).playerIndex, 'confirm')
    expect(waiting(response)).toMatchObject({ playerIndex: 1, request: { kind: 'select-trigger' } })
    expect(values(response)).toEqual(expect.arrayContaining(['B079_Corf', opponent]))
    expect(response.state.players[1]!.resources).toMatchObject({ stone: 0, food: 5 })
  })
})

describe('L6–L7: freezing and non-independent reactions', () => {
  it('L6 an open selector keeps the setting it froze; the next one uses the new setting', () => {
    const third = 'TEST_AfterThird'
    const session = work(state => {
      orderReactionsManually(state)
      state.actionSpaces.find(space => space.id === 'clay-pit')!.resources.clay = 2
    })
    const after = (id: string, resource: 'food' | 'clay' | 'reed'): CardListenerRegistration => ({
      id, cardIds: [id], actionSpaces: ['forest', 'clay-pit'], phases: ['after'],
      handler: () => ({ sourceCard: id, flow: { type: 'leaf', actionId: 'gain', params: { [resource]: 1 } } }),
    })
    register(session, [after(GAIN, 'food'), after(OPTIONAL, 'clay'), after(third, 'reed')])
    let response = session.takeAction(0, 'forest')
    expect(values(response)).toEqual([GAIN, OPTIONAL, third, '__pass__'])
    response = session.setPlayerPreferences(0, { autoResolveIndependentReactions: true })
    expect(response.ok, response.error).toBe(true)
    response = choose(session, response, GAIN)
    expect(values(response)).toEqual([OPTIONAL, third, '__pass__'])
    response = choose(session, response, OPTIONAL)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 6, clay: 1, reed: 1 })
    response = session.resolveChoice(0, 'confirm')
    expect(response.ok, response.error).toBe(true)
    response = session.takeAction(1, 'reed-bank')
    expect(response.ok, response.error).toBe(true)
    response = session.resolveChoice(1, 'confirm')
    expect(response.ok, response.error).toBe(true)
    response = session.takeAction(0, 'clay-pit')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 7, clay: 4, reed: 2 })
    expect(waiting(response).request.kind).toBe('confirm-next-player')
  })

  it('L7 reactions that pay are never independent: the owner orders them in either setting', () => {
    for (const manual of [false, true]) {
      const session = work(state => { if (manual) orderReactionsManually(state) })
      register(session, [
        forestAfter(PAY, { type: 'seq', children: [
          { type: 'leaf', actionId: 'pay', params: { cost: { food: 1 } } },
          { type: 'leaf', actionId: 'gain', params: { clay: 1 } },
        ] }),
        forestAfter(GAIN, { type: 'xor', children: [
          { type: 'leaf', actionId: 'gain', params: { reed: 1 } },
          { type: 'leaf', actionId: 'gain', params: { stone: 1 } },
        ] }),
      ])
      const response = session.takeAction(0, 'forest')
      expect(values(response)).toEqual([PAY, GAIN, '__pass__'])
      expect(passDisabled(response)).toBe(true)
      expect(response.state.players[0]!.resources).toMatchObject({ food: 5, clay: 0, reed: 0, stone: 0 })
    }
  })
})

describe('L8: a reaction that only keeps a record', () => {
  const RECORDER = 'A053_Claypipe'
  const recorded = (response: SessionResponse, seat = 0) =>
    readWorkPhaseTally(response.state, response.state.players[seat]!, RECORDER)
  const asked = (response: SessionResponse) => {
    const { playerIndex, request } = waiting(response)
    return { playerIndex, kind: request.kind, options: request.options?.map(({ sourceCard, labelKey, disabled }) => ({ sourceCard, labelKey, disabled })) }
  }
  type Zone = 'minorHand' | 'minorPlayed'
  const holding = (cardId: string, zone: Zone, configure: (state: GameState) => void) => work(state => {
    state.players[0]![zone] = [cardId]
    configure(state)
  })

  type Window = { space: string; listener: Pick<CardListenerRegistration, 'actions' | 'actionSpaces' | 'phases'>; zones: Zone[]; configure?: (state: GameState) => void }
  const windows: [string, Window][] = [
    [RECORDER, { space: 'forest', listener: { actions: ['collect'], phases: ['after'] }, zones: ['minorHand', 'minorPlayed'] }],
    ['G038_CustomImprovements', { space: 'major-improvement', listener: { actions: ['improvement'], phases: ['before'] }, zones: ['minorHand'], configure: state => {
      revealRoundSpaces(state, 'major-improvement')
      state.players[0]!.resources.clay = 2
    } }],
    ['CFL004_EducationalBuilding', { space: 'fishing', listener: { actionSpaces: ['fishing'], phases: ['after'] }, zones: ['minorHand', 'minorPlayed'], configure: state => {
      setActiveWorkerCount(state.players[0]!, 3)
      setWorkersAtHome(state, state.players[0]!, 1)
    } }],
    ['A017_ReclamationPlow', { space: 'sheep-market', listener: { actions: ['collect'], phases: ['before'] }, zones: ['minorPlayed'], configure: state => {
      revealRoundSpaces(state, 'sheep-market')
      state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 1
    } }],
  ]
  it.each(windows.flatMap(([cardId, window]) => window.zones.flatMap(zone => (['on', 'off'] as const).map(setting => [cardId, zone, setting, window] as const))))(
    '%s in %s, setting %s: asks what it would ask without the card', (recorder, zone, setting, { space, listener, configure }) => {
      const reaction = (id: string, flow: NonNullable<ReturnType<CardListenerRegistration['handler']>>['flow']): CardListenerRegistration =>
        ({ id, cardIds: [id], ...listener, handler: () => ({ sourceCard: id, flow }) })
      const optional = reaction(OPTIONAL, { type: 'leaf', actionId: 'gain', optional: true, params: { reed: 1 } })
      const pay = reaction(PAY, { type: 'leaf', actionId: 'pay', params: { cost: { food: 1 } } })
      for (const reactions of [[optional], [pay], [optional, pay]]) {
        const [kept, plain] = [recorder, '__test_placeholder__'].map(cardId => {
          const session = holding(cardId, zone, state => {
            if (setting === 'off') orderReactionsManually(state)
            configure?.(state)
          })
          register(session, reactions)
          return session.takeAction(0, space)
        })
        expect(asked(kept!)).toEqual(asked(plain!))
        expect(Object.keys(kept!.state.players[0]!.cardStates[recorder]?.extraData ?? {})).not.toEqual([])
      }
    })

  it.each(['minorHand', 'minorPlayed'] as const)('off: undo and a second try keep one record and the same question, card in %s', zone => {
    const session = holding(RECORDER, zone, orderReactionsManually)
    register(session, [
      { id: GAIN, cardIds: [GAIN], actions: ['collect'], phases: ['after'],
        handler: () => ({ sourceCard: GAIN, flow: { type: 'leaf', actionId: 'gain', params: { food: 1 } } }) },
      { id: OPTIONAL, cardIds: [OPTIONAL], actions: ['collect'], phases: ['after'],
        handler: () => ({ sourceCard: OPTIONAL, flow: { type: 'leaf', actionId: 'gain', optional: true, params: { reed: 1 } } }) },
    ])
    const first = session.takeAction(0, 'forest')
    expect(values(first)).toEqual([GAIN, OPTIONAL, '__pass__'])
    expect(recorded(first)).toBe(3)
    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    expect(recorded(undone)).toBe(0)
    const again = session.takeAction(0, 'forest')
    expect(again.interaction).toEqual(first.interaction)
    const done = choose(session, choose(session, again, GAIN), OPTIONAL)
    expect(recorded(done)).toBe(3)
  })

  it('off: another player’s hand never takes over the turn', () => {
    const session = work(state => {
      orderReactionsManually(state)
      state.players[1]!.minorHand = [RECORDER]
    })
    register(session, [{
      id: GAIN, cardIds: [GAIN], actions: ['collect'], phases: ['after'], scope: 'opponent',
      handler: () => ({ sourceCard: GAIN, flow: { type: 'leaf', actionId: 'gain', params: { food: 1 } } }),
    }], 1)
    const response = session.takeAction(0, 'forest')
    expect(waiting(response)).toMatchObject({ playerIndex: 0, request: { kind: 'confirm-next-player' } })
    expect(response.state.players[1]!.resources.food).toBe(6)
    expect(recorded(response)).toBe(3)
  })
})
