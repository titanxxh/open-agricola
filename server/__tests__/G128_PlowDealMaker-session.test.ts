import { expect, it, onTestFinished } from 'vitest'
import { isCardFlagged } from '../../shared/cards/helpers/card-state'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { emptyResources } from '../../shared/contract/state-constants'
import { sessionOptions } from './_helpers/card-regression-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { createWorkSession, forkSession } from './_helpers/session-fixtures'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { goodsOf, ok, turnIntoFood } from './_helpers/single-card-session'

const id = 'G128_PlowDealMaker'

it.each(['both', 'actor full', 'owner full', 'one food'])('farmland %s', mode => {
  const session = mixedSession(3, (_, p, q) => {
    q.occupationPlayed = [id]
    q.resources.food = mode === 'one food' ? 1 : 2
    if (mode.endsWith('full')) {
      const target = mode === 'owner full' ? q : p
      target.fields = Array.from({ length: 15 }, (_, i) => ({ row: Math.floor(i / 5), col: i % 5, stacks: [] }))
        .filter(f => !target.roomTiles.some(t => t.row === f.row && t.col === f.col))
    }
  })
  let r = session.takeAction(0, 'farmland')
  if (mode === 'actor full') {
    expect(r.ok).toBe(false)
    expect(goodsOf(r, 1).food).toBe(2)
    return
  }
  for (let n = 0; n < 8 && r.interaction.stateId === 'wait' && r.interaction.request.kind !== 'confirm-next-player'; n++) {
    const i = r.interaction
    if (i.request.kind === 'confirm-player-switch') r = confirmPlayerSwitch(session)
    else if (i.request.kind === 'farm-select') r = session.commitSelectionChoice(i.playerIndex, { tile: { row: 0, col: 3 } })
    else {
      expect(i.playerIndex).toBe(1)
      r = resolveNonSkipChoice(session, r)
    }
  }
  ok(r)
  expect(r.state.players.map(p => p.fields.length)).toEqual([1, mode === 'both' ? 1 : mode === 'owner full' ? 13 : 0])
  expect(r.state.players.map(p => p.resources.food)).toEqual([mode === 'both' ? 12 : 10, mode === 'both' ? 0 : mode === 'one food' ? 1 : 2])
})

const winterDeal = (food: number, grain = 0, actorGoods = { food: 1, grain: 0 }, extraMinors: string[] = []) => {
  const session = createWorkSession({
    options: { playerCount: 3, enableThroughTheSeasons: true },
    configure: state => {
      state.round = 9
      state.throughTheSeasons = { startSeason: 'winter', currentSeason: 'winter' }
      const actor = state.players[0]!
      actor.resources = { ...emptyResources, ...actorGoods }
      actor.minorPlayed = ['G019_ScrapyardPlow', ...extraMinors]
      actor.minorHand = ['B068_Beanfield', 'A003_PaperKnife']
      state.players[1]!.occupationPlayed = [id]
      state.players[1]!.resources = { ...emptyResources, food, grain }
    },
  })
  onTestFinished(() => session.dispose())
  const discard = resolveNonSkipChoice(session, session.takeAction(0, 'farmland'))
  ok(resolveNonSkipChoice(session, discard))
  ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } }))
  const offer = ok(confirmPlayerSwitch(session))
  expect(offer.interaction).toMatchObject({ playerIndex: 1, sourceCard: id })
  return session
}

const acceptWinterDeal = (food: number, grain = 0, actorFood = 1) => {
  const session = winterDeal(food, grain, { food: actorFood, grain: 0 })
  const paid = ok(resolveNonSkipChoice(session, session.getState()))
  expect(goodsOf(paid).food).toBe(actorFood - 1 + 2)
  expect(goodsOf(paid, 1).food).toBe(food - 2)
  return session
}

it.each(['decline', 'undo then decline'])('keeps the first field across a saved handoff and %s', path => {
  const blocked = path === 'undo then decline'
  const session = forkSession(blocked ? acceptWinterDeal(2) : winterDeal(3))
  onTestFinished(() => session.dispose())
  if (blocked) expect(session.getState().interaction).toMatchObject({ playerIndex: 1, request: { kind: 'engine-blocked' } })
  const offer = blocked ? ok(session.undoStep()) : session.getState()
  expect(offer.interaction).toMatchObject({ playerIndex: 1, sourceCard: id })
  expect(goodsOf(offer).food).toBe(0)
  expect(goodsOf(offer, 1).food).toBe(blocked ? 2 : 3)
  const handoff = ok(resolveSkipChoice(session, offer))
  expect(handoff.interaction).toMatchObject({ playerIndex: 1, request: { kind: 'confirm-player-switch' } })
  const done = ok(confirmPlayerSwitch(session))
  expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(done.state.players[0]!.fields).toMatchObject([{ row: 0, col: 1 }])
  expect(done.state.players[1]!.fields).toHaveLength(0)
  expect(done.state.events.filter(event => event.type === 'farm.fieldPlowed')).toHaveLength(1)
})

it.each([
  { withdraw: false, exchange: true },
  { withdraw: true, exchange: false },
])('returns the exchange decision to the actor after a decline (withdraw payment: $withdraw, exchange: $exchange)', ({ withdraw, exchange }) => {
  const deal = winterDeal(3, 0, { food: 1, grain: 1 })
  if (withdraw) {
    const paid = ok(resolveNonSkipChoice(deal, deal.getState()))
    expect(goodsOf(paid, 1).food).toBe(1)
    ok(deal.undoStep())
  }
  const handoff = ok(resolveSkipChoice(deal, deal.getState()))
  expect(handoff.interaction).toMatchObject({
    playerIndex: 1, request: { kind: 'confirm-player-switch', fromPlayerIndex: 1, toPlayerIndex: 0 },
  })
  const restored = forkSession(deal)
  onTestFinished(() => restored.dispose())
  if (withdraw) {
    const offer = ok(restored.undoStep())
    expect(offer.interaction).toMatchObject({ playerIndex: 1, sourceCard: id })
    ok(resolveSkipChoice(restored, offer))
  }
  const window = ok(confirmPlayerSwitch(restored))
  expect(window.interaction).toMatchObject({ playerIndex: 0, promptKey: 'ui.interactionBeforeAnytime' })
  expect(window.interaction.allowedCommands).not.toContain('undoStep')
  expect(goodsOf(window)).toMatchObject({ food: 0, grain: 1 })
  expect(goodsOf(window, 1).food).toBe(3)
  const session = forkSession(restored)
  onTestFinished(() => session.dispose())
  expect(session.undoStep().ok).toBe(false)
  expect(session.undoAction().ok).toBe(false)
  if (exchange) {
    expect(goodsOf(turnIntoFood(session, { grain: 1 })).food).toBe(1)
    ok(session.undoStep())
    const back = ok(session.undoStep())
    expect(back.interaction).toMatchObject({ playerIndex: 0, promptKey: 'ui.interactionBeforeAnytime' })
    expect(back.interaction.allowedCommands).not.toContain('undoStep')
    expect(goodsOf(back)).toMatchObject({ food: 0, grain: 1 })
    expect(goodsOf(turnIntoFood(session, { grain: 1 })).food).toBe(1)
  }
  let done = ok(session.resolveChoice(0, 'continue'))
  if (exchange) {
    expect(done.interaction).toMatchObject({ playerIndex: 0, request: { kind: 'farm-select' } })
    done = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }))
  }
  expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(done.state.players.map(p => p.fields.length)).toEqual([exchange ? 2 : 1, 0, 0])
  expect(goodsOf(done)).toMatchObject({ food: 0, grain: exchange ? 0 : 1 })
})

it.each([
  { choice: 'finish', grain: 1, fields: 1 },
  { choice: 'ordinary', grain: 1, fields: 2 },
  { choice: 'iron', grain: 1, fields: 2 },
  { choice: 'iron', grain: 2, fields: 3 },
])('after a decline, restores the winter payment window before choosing $choice with $grain grain', ({ choice, grain, fields }) => {
  const iron = 'F020_IronPlow'
  const deal = winterDeal(3, 0, { food: 1, grain }, [iron])
  ok(resolveSkipChoice(deal, deal.getState()))
  const window = ok(confirmPlayerSwitch(deal))
  expect(window.interaction).toMatchObject({ playerIndex: 0, promptKey: 'ui.interactionBeforeAnytime' })
  const session = forkSession(deal)
  onTestFinished(() => session.dispose())
  if (choice !== 'finish') turnIntoFood(session, { grain: 1 })
  let result = ok(session.resolveChoice(0, 'continue'))
  if (choice !== 'finish') {
    expect(result.interaction).toMatchObject({ promptKey: 'ui.interactionSelectReplacement' })
    const options = sessionOptions(result)
    const replacement = options.find(o => o.sourceCard === iron)
    const ordinary = options.find(o => o.labelKey === 'ui.interactionDoNotReplace')
    expect(replacement).toBeDefined()
    expect(ordinary).toBeDefined()
    result = ok(session.resolveChoice(0, replacement!.value))
    expect(isCardFlagged(result.state.players[0]!, iron)).toBe(false)
    if (choice === 'ordinary') {
      expect(ok(session.undoStep()).interaction).toMatchObject({ promptKey: 'ui.interactionSelectReplacement' })
      result = ok(session.resolveChoice(0, ordinary!.value))
    }
    expect(result.interaction).toMatchObject({ request: { kind: 'farm-select' } })
    result = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }))
    if (fields === 3) {
      expect(result.interaction).toMatchObject({ promptKey: 'ui.interactionBeforeAnytime' })
      turnIntoFood(session, { grain: 1 })
      expect(ok(session.resolveChoice(0, 'continue')).interaction).toMatchObject({ request: { kind: 'farm-select' } })
      result = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 3 } }))
    }
  }
  expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(result.state.players.map(p => p.fields.length)).toEqual([fields, 0, 0])
  expect(isCardFlagged(result.state.players[0]!, iron)).toBe(choice === 'iron')
  expect(goodsOf(result)).toMatchObject({ food: 0, grain: choice === 'finish' ? 1 : 0 })
})

it.each([
  { iron: 'F020_IronPlow', blocked: true },
  { iron: 'CWM091_IronPlow', blocked: false },
])('recovers the saved flag-first $iron replacement after a decline (blocked: $blocked)', ({ iron, blocked }) => {
  const deal = winterDeal(3, 0, { food: 1, grain: 1 }, [iron])
  deal.withCtx(() => requireActiveCardRegistry('retained replacement').registerListener({
    id: `${iron}-replace-plow`, cardIds: [iron], actions: ['plow'], phases: ['computeReplace'],
    handler: () => ({
      decline: true, sourceCard: iron,
      alternativeFlow: {
        type: 'seq', choiceLabelKey: `cards.${iron}.name`,
        children: [
          { type: 'leaf', actionId: 'special-effect', params: { kind: 'set-flag', flag: true } },
          { type: 'leaf', actionId: 'plow' },
          { type: 'leaf', actionId: 'plow' },
          { type: 'leaf', actionId: 'sow', optional: true },
        ],
      },
    }),
  }))
  ok(resolveSkipChoice(deal, deal.getState()))
  const menu = ok(confirmPlayerSwitch(deal))
  expect(sessionOptions(menu)).toMatchObject([{ sourceCard: iron }])
  if (blocked) {
    expect(ok(resolveNonSkipChoice(deal, menu)).interaction).toMatchObject({ request: { kind: 'engine-blocked' } })
  }
  const recovered = forkSession(deal)
  onTestFinished(() => recovered.dispose())
  if (blocked) {
    expect(isCardFlagged(recovered.state.players[0]!, iron)).toBe(true)
    ok(recovered.undoStep())
  }
  const session = forkSession(recovered)
  onTestFinished(() => session.dispose())
  expect(session.getState().interaction).toMatchObject({ playerIndex: 0, promptKey: 'ui.interactionBeforeAnytime' })
  expect(session.undoStep().ok).toBe(false)
  turnIntoFood(session, { grain: 1 })
  const options = sessionOptions(ok(session.resolveChoice(0, 'continue')))
  expect(options).toMatchObject([{ sourceCard: iron }, { labelKey: 'ui.interactionDoNotReplace' }])
  ok(session.resolveChoice(0, options[1]!.value))
  const done = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }))
  expect(done.state.players[0]!.fields).toHaveLength(2)
  expect(isCardFlagged(done.state.players[0]!, iron)).toBe(false)
})

it.each([0, 2])('recovers a saved undo rejection with %i grain and publishes the restored offer', grain => {
  const session = acceptWinterDeal(2, grain)
  const cursor = session.createSessionPrivateCursor()
  const [scope] = cursor.provisionalContinuationScopes
  scope!.guarded = true
  scope!.canRestoreOnExhaustion = false
  session.restoreSessionPrivateCursor(cursor)
  const rejected = session.undoStep()
  expect(rejected.error).toBe('commandRejected')
  if (grain) {
    expect(ok(session.resolveChoice(1, 'continue')).interaction).toMatchObject({ request: { kind: 'engine-blocked' } })
  } else {
    expect(rejected.interaction.allowedCommands).toEqual([])
  }
  const saved = session.createSessionPrivateCursor()
  saved.provisionalContinuationScopes[0]!.canRestoreOnExhaustion = true
  const unrelated = { ...saved.failedAuthoritativeCommands[0]!, interactionKey: '{"hostNodeId":"other"}' }
  saved.failedAuthoritativeCommands.push(unrelated)
  session.restoreSessionPrivateCursor(saved)
  expect(session.createSessionPrivateCursor().failedAuthoritativeCommands).toEqual([unrelated])
  expect(session.getState().interaction.allowedCommands).toContain('undoStep')
  if (grain) expect(ok(session.undoStep()).interaction).toMatchObject({ promptKey: 'ui.interactionBeforeAnytime' })
  ok(session.undoStep())
  const resumed = forkSession(session)
  onTestFinished(() => resumed.dispose())
  const offer = resumed.getState()
  expect(offer.interaction).toMatchObject({ playerIndex: 1, request: { kind: 'choice' }, sourceCard: id })
  expect(goodsOf(offer, 1).food).toBe(2)
  ok(resolveSkipChoice(resumed, offer))
  expect(ok(confirmPlayerSwitch(resumed)).state.players[0]!.fields).toHaveLength(1)
})

it('preserves a guard that already held before the offer', () => {
  const session = forkSession(acceptWinterDeal(3, 1, 2))
  onTestFinished(() => session.dispose())
  expect(session.getState().interaction.allowedCommands).not.toContain('takeAnytimeAction')
  expect(session.takeAnytimeAction(1, 'exchange').ok).toBe(false)
  expect(goodsOf(ok(session.undoStep())).food).toBe(1)
})

it('keeps the payment after a protected disclosure during the response', () => {
  const session = acceptWinterDeal(3)
  ok(session.devDrawCard(1, 'A001_Shelter'))
  const resumed = forkSession(session)
  onTestFinished(() => resumed.dispose())
  expect(resumed.undoStep()).toMatchObject({ ok: false, error: 'cannot undo past boundary' })
  expect(goodsOf(resumed.getState()).food).toBe(2)
  ok(resumed.commitSelectionChoice(1, { tile: { row: 0, col: 3 } }))
})

it.each(['after paying', 'after undoing the deal'])('lets the responder exchange grain %s to plow in winter', when => {
  const session = acceptWinterDeal(2, 2)
  expect(session.getState().interaction).toMatchObject({ playerIndex: 1, promptKey: 'ui.interactionBeforeAnytime' })
  if (when === 'after undoing the deal') ok(session.undoStep())
  const exchanged = turnIntoFood(session, { grain: 1 }, 1)
  const plow = when === 'after paying' ? session.resolveChoice(1, 'continue') : resolveNonSkipChoice(session, exchanged)
  expect(ok(plow).interaction).toMatchObject({ playerIndex: 1, request: { kind: 'farm-select' } })
  const done = ok(session.commitSelectionChoice(1, { tile: { row: 0, col: 3 } }))
  expect(done.state.players[1]!.fields).toHaveLength(1)
  expect(goodsOf(done, 1)).toMatchObject({ food: 0, grain: 1 })
  expect(goodsOf(done).food).toBe(2)
})

it('allows undo through the payment while the responder still controls the handoff', () => {
  const session = acceptWinterDeal(3)
  const handoff = ok(session.commitSelectionChoice(1, { tile: { row: 0, col: 3 } }))
  expect(handoff.interaction).toMatchObject({ playerIndex: 1, request: { kind: 'confirm-player-switch' } })
  const plow = ok(session.undoStep())
  expect(plow.interaction).toMatchObject({ playerIndex: 1, request: { kind: 'farm-select' } })
  expect(plow.state.players[1]!.fields).toHaveLength(0)
  expect(goodsOf(plow, 1).food).toBe(1)
  const offer = ok(session.undoStep())
  expect(offer.interaction).toMatchObject({ playerIndex: 1, sourceCard: id, request: { kind: 'choice' } })
  expect(goodsOf(offer).food).toBe(0)
  expect(goodsOf(offer, 1).food).toBe(3)
})

it('seals the completed deal once the responder confirms the handoff', () => {
  const session = acceptWinterDeal(3)
  ok(session.commitSelectionChoice(1, { tile: { row: 0, col: 3 } }))
  const actor = ok(confirmPlayerSwitch(session))
  expect(actor.interaction).toMatchObject({ playerIndex: 0, request: { kind: 'farm-select' } })
  expect(session.undoStep().ok).toBe(false)
  expect(session.undoAction().ok).toBe(false)
  const done = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }))
  expect(done.state.players.map(player => player.fields.length)).toEqual([2, 1, 0])
  expect(goodsOf(done).food).toBe(1)
  expect(goodsOf(done, 1).food).toBe(0)
})
