import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState } from '../../shared/contract/types'
import { choice, play, WHEEL, DOUBLE, MOLD } from './_helpers/audit/ae-negative-04-plows'
import { completeRound } from './_helpers/audit/ae-negative-31-plows'
import { createWorkSession, forkSession, loadTestCardImpls } from './_helpers/session-fixtures'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const FERTILIZERS = 'A073_AgriculturalFertilizers'
const SKIMMER = 'E017_SkimmerPlow'
const SWING = 'C019_SwingPlow'
const TURNWREST = 'D020_TurnwrestPlow'
const MAKER = 'D090_PlowMaker'
const pairs = [
  { card: WHEEL, stock: 0 }, { card: DOUBLE, stock: 0 },
  { card: SWING, stock: 4 }, { card: TURNWREST, stock: 2 },
]
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(card: string, configure?: (state: GameState) => void) {
  const session = createWorkSession({ seed: 73, configure(state) {
    state.round = 14
    const owner = state.players[0]!
    owner.minorPlayed = [FERTILIZERS, card]
    owner.occupationPlayed = ['A125_Priest', 'A110_Roughcaster']
    Object.assign(owner.resources, { grain: 1, vegetable: 1 })
    owner.pastures = [{ id: 'pasture', tiles: [{ row: 1, col: 3 }], animalType: null, animalCount: 0 }]
    owner.fenceSegments = ['H-1-3', 'H-2-3', 'V-1-3', 'V-1-4'].map(edge => ({
      edge, type: 'fence', source: { kind: 'own', ownerPlayerId: owner.id },
    }))
    if (card === DOUBLE) {
      state.round = 3
      owner.minorPlayed = [FERTILIZERS]
      owner.minorHand = [card]
      owner.resources.grain = 2
    }
    if (card === SWING) owner.occupationPlayed.push('C123_Freemason')
    const stock = pairs.find(pair => pair.card === card)?.stock
    if (stock) owner.cardStates[card] = { stack: Array(stock).fill('field') }
    configure?.(state)
  } })
  sessions.push(session)
  return session
}

function plow(session: GameSession, pending: SessionResponse, col: number, source?: string) {
  expect(pending.interaction).toMatchObject({ playerIndex: 0, request: { kind: 'farm-select', farm: { farmType: 'plow' } } })
  expect(pending.interaction.stateId === 'wait' && pending.interaction.sourceCard).toBe(source)
  const result = session.commitSelectionChoice(0, { tile: { row: 0, col } })
  expect(result.ok, result.error).toBe(true)
  return result
}

function accept(session: GameSession, pending: SessionResponse, card: string) {
  expect(pending.interaction).toMatchObject({ playerIndex: 0, sourceCard: card, request: { kind: 'choice' } })
  return resolveNonSkipChoice(session, pending)
}

describe('Agricultural Fertilizers and two-field plowing', () => {
  it('plows the Farmland field first, then the Skimmer field, and sows both with reduced yields', () => {
    const session = setup(SKIMMER)
    const extra = plow(session, session.takeAction(0, 'farmland'), 1)
    const offer = plow(session, accept(session, extra, SKIMMER), 2, SKIMMER)
    const sow = accept(session, offer, FERTILIZERS)
    expect(sow.interaction).toMatchObject({ request: { kind: 'farm-select', farm: { farmType: 'sow' } } })
    const done = session.commitSelectionChoice(0, { crops: [
      { row: 0, col: 1, crop: 'grain' }, { row: 0, col: 2, crop: 'vegetable' },
    ] })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.resources).toMatchObject({ grain: 0, vegetable: 0 })
    expect(done.state.players[0]!.fields.map(field => field.stacks)).toEqual([
      [{ kind: 'grain', remaining: 2 }], [{ kind: 'vegetable', remaining: 1 }],
    ])
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it.each([false, true])('extends only the Farmland plow granted by Steam Plow and sows after all fields (Swing Plow %s)', swing => {
    const steam = 'D018_SteamPlow'
    const session = setup(SKIMMER, state => {
      state.round = 5
      const owner = state.players[0]!
      owner.minorPlayed.push(steam)
      if (swing) {
        owner.occupationPlayed.push('C123_Freemason')
        owner.minorPlayed.push(SWING)
        owner.cardStates[SWING] = { stack: ['field', 'field'] }
      }
      Object.assign(owner.resources, { wood: 2, food: 1 })
    })
    const home = completeRound(session, ['grain-seeds', 'forest', 'clay-pit', 'reed-bank'])
    let normal = accept(session, home, steam)
    if (swing) {
      const second = plow(session, accept(session, normal, SWING), 1, SWING)
      normal = plow(session, accept(session, second, SWING), 2, SWING)
    }
    const col = swing ? 4 : 2
    const extra = plow(session, normal, col - 1, steam)
    expect(extra.state.players[0]!.resources).toMatchObject({ wood: 0, food: 0 })
    const offer = plow(session, accept(session, extra, SKIMMER), col, SKIMMER)
    expect(offer.interaction).toMatchObject({ sourceCard: FERTILIZERS })
    accept(session, swing ? resolveSkipChoice(session, offer) : offer, FERTILIZERS)
    const done = session.commitSelectionChoice(0, { crops: [{ row: 0, col, crop: 'grain' }] })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.fields.at(-1)?.stacks).toEqual([{ kind: 'grain', remaining: 2 }])
    expect(done.state.events.filter(event => event.type === 'worker.placed')).toHaveLength(4)
    expect(done.state.round).toBe(6)
  })

  it('does not grant Sow when the Skimmer field is declined', () => {
    const session = setup(SKIMMER)
    const extra = plow(session, session.takeAction(0, 'farmland'), 1)
    const done = resolveSkipChoice(session, extra)
    expect(done.state.players[0]!.fields).toHaveLength(1)
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it('resolves Cultivation sowing before the extra Sow, with both fields available', () => {
    const session = setup(SKIMMER)
    const extra = plow(session, session.takeAction(0, 'cultivation'), 1)
    const normal = plow(session, accept(session, extra, SKIMMER), 2, SKIMMER)
    expect(normal.interaction).toMatchObject({ request: { kind: 'choice' } })
    choice(session, normal, o => o.labelKey === 'actions.sow.name')
    const offer = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }] })
    accept(session, offer, FERTILIZERS)
    const done = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop: 'vegetable' }] })
    expect(done.state.players[0]!.fields.map(field => field.stacks[0]?.remaining)).toEqual([1, 2])
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it('does not offer Skimmer when using Cultivation only to sow', () => {
    const session = setup(SKIMMER, state => { state.players[0]!.fields = [{ row: 0, col: 1, stacks: [] }] })
    choice(session, session.takeAction(0, 'cultivation'), o => o.labelKey === 'actions.sow.name')
    const afterSow = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop: 'grain' }] })
    const done = choice(session, afterSow, o => o.value === '__done__')
    expect(done.state.players[0]!.fields).toHaveLength(1)
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it.each(pairs)('$card offers one Sow after all fields, including the later Farmland field', ({ card, stock }) => {
    const session = setup(card)
    const start = card === DOUBLE ? play(session, card) : session.takeAction(0, 'farmland')
    const second = plow(session, accept(session, start, card), 1, card)
    const afterPair = plow(session, accept(session, second, card), 2, card)
    const offer = card === DOUBLE ? afterPair : plow(session, afterPair, 3)
    if (stock) expect(offer.state.players[0]!.cardStates[card]?.stack ?? []).toHaveLength(stock - 2)
    accept(session, offer, FERTILIZERS)
    const col = card === DOUBLE ? 2 : 3
    const done = session.commitSelectionChoice(0, { crops: [{ row: 0, col, crop: 'grain' }] })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.fields.at(-1)?.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it.each(pairs)('$card cannot combine one card field with an independent plow', ({ card, stock }) => {
    const session = setup(card)
    const start = card === DOUBLE ? play(session, card) : session.takeAction(0, 'farmland')
    const second = plow(session, accept(session, start, card), 1, card)
    const decline = resolveSkipChoice(session, second)
    const done = card === DOUBLE ? decline : plow(session, decline, 2)
    if (stock) expect(done.state.players[0]!.cardStates[card]?.stack).toHaveLength(stock - 1)
    if (card === WHEEL) expect(done.state.players[0]!.cardStates[card]?.flagged).toBe(true)
    expect(done.state.players[0]!.fields).toHaveLength(card === DOUBLE ? 1 : 2)
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it.each([MOLD, MAKER])('%s and Farmland are independent single plows', card => {
    const session = setup(card, state => {
      const owner = state.players[0]!
      if (card === MOLD) owner.cardStates[card] = { stack: ['field', 'field'] }
      else {
        owner.minorPlayed = [FERTILIZERS]
        owner.occupationPlayed.push(card)
        owner.resources.food = 1
      }
    })
    const normal = plow(session, accept(session, session.takeAction(0, 'farmland'), card), 1, card)
    const done = plow(session, normal, 2)
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it('grants two separate Sows for Wheel Plow and the space extended by Skimmer', () => {
    const session = setup(WHEEL, state => { state.players[0]!.minorPlayed.push(SKIMMER) })
    const second = plow(session, accept(session, session.takeAction(0, 'farmland'), WHEEL), 1, WHEEL)
    const normal = plow(session, accept(session, second, WHEEL), 2, WHEEL)
    const extra = plow(session, normal, 3)
    const firstSow = plow(session, accept(session, extra, SKIMMER), 4, SKIMMER)
    expect(firstSow.interaction).toMatchObject({ sourceCard: FERTILIZERS })
    const secondSow = resolveSkipChoice(session, firstSow)
    accept(session, secondSow, FERTILIZERS)
    const done = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 4, crop: 'grain' }] })
    expect(done.state.players[0]!.fields[3]?.stacks).toEqual([{ kind: 'grain', remaining: 2 }])
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it('skips the bonus Sow when no crops are available', () => {
    const session = setup(SKIMMER, state => { Object.assign(state.players[0]!.resources, { grain: 0, vegetable: 0 }) })
    const extra = plow(session, session.takeAction(0, 'farmland'), 1)
    const done = plow(session, accept(session, extra, SKIMMER), 2, SKIMMER)
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  function lastSpace(card: string, before?: string) {
    return setup(card, state => {
      const owner = state.players[0]!
      if (before) owner.minorPlayed.push(before)
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 5; col++) {
          if (owner.roomTiles.some(tile => tile.row === row && tile.col === col)) continue
          if ((row === 0 && col === 4) || (row === 1 && col === 3)) continue
          owner.fields.push({ row, col, stacks: [] })
        }
      }
    })
  }

  it.each([WHEEL, SWING, TURNWREST])('%s keeps its use if another effect plows the last tile first', card => {
    const other = 'Test_BeforePlow'
    const session = lastSpace(card, other)
    loadTestCardImpls(session, { [other]: { listeners: [{
      id: 'test-plow-last-tile', cardIds: [other], actions: ['plow'], phases: ['before'], mandatory: true,
      handler: context => {
        if (context.sourceCard !== card) return
        return { sourceCard: other, flow: { type: 'leaf', actionId: 'plow', sourceCard: other } }
      },
    }] } })
    const offer = session.takeAction(0, 'farmland')
    const before = offer.state.players[0]!.cardStates[card]?.stack?.length
    const done = plow(session, accept(session, offer, card), 4, other)
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
    const stored = done.state.players[0]!.cardStates[card]
    if (card === WHEEL) expect(stored?.flagged).not.toBe(true)
    else expect(stored?.stack?.length).toBe(before)
  })

  it('does not offer Skimmer after plowing the last free space', () => {
    const session = lastSpace(SKIMMER)
    const done = plow(session, session.takeAction(0, 'farmland'), 4)
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it('keeps the second field available when restoring a new Farmland action', () => {
    const session = setup(SKIMMER)
    session.takeAction(0, 'farmland')
    const restored = forkSession(session)
    sessions.push(restored)
    const extra = plow(restored, restored.getState(), 1)
    const offer = plow(restored, accept(restored, extra, SKIMMER), 2, SKIMMER)
    expect(offer.interaction).toMatchObject({ sourceCard: FERTILIZERS })
    expect(resolveSkipChoice(restored, offer).interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it.each([
    { space: 'farmland', accepted: true }, { space: 'farmland', accepted: false },
    { space: 'cultivation', accepted: true }, { space: 'cultivation', accepted: false },
  ])('restoring $space respects the old Skimmer choice (accepted $accepted)', ({ space, accepted }) => {
    const session = setup(SKIMMER)
    loadTestCardImpls(session, { [SKIMMER]: { listeners: [{
      id: 'E17-skimmer-plow-before-place-farmer', cardIds: [SKIMMER], actionSpaces: [space], phases: ['before'],
      handler: () => ({ sourceCard: SKIMMER, flow: { type: 'leaf', actionId: 'plow', sourceCard: SKIMMER, optional: true } }),
    }] } })
    const offer = session.takeAction(0, space)
    if (accepted) plow(session, accept(session, offer, SKIMMER), 1, SKIMMER)
    else resolveSkipChoice(session, offer)
    const restored = forkSession(session)
    sessions.push(restored)
    const pending = restored.getState()
    const normal = pending.interaction.stateId === 'wait' && pending.interaction.request.kind === 'choice'
      ? choice(restored, pending, o => o.labelKey === 'actions.plow.name')
      : pending
    const after = plow(restored, normal, 2)
    expect(after.interaction.stateId === 'wait' && after.interaction.sourceCard).not.toBe(SKIMMER)
    const done = space === 'cultivation' ? choice(restored, after, o => o.value === '__done__') : after
    expect(done.state.players[0]!.fields).toHaveLength(accepted ? 2 : 1)
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it('restores the earned Sow while the regular field is still pending', () => {
    const session = setup(SWING)
    const second = plow(session, accept(session, session.takeAction(0, 'farmland'), SWING), 1, SWING)
    plow(session, accept(session, second, SWING), 2, SWING)
    const restored = forkSession(session)
    sessions.push(restored)
    const offer = plow(restored, restored.getState(), 3)
    expect(offer.interaction).toMatchObject({ sourceCard: FERTILIZERS })
    expect(resolveSkipChoice(restored, offer).interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })
})
