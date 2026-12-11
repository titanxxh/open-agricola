import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { readCardResourceStats } from '../../shared/cards/helpers/card-state'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD = 'B138_ForestGuardian'
const FIREPLACE = 'Major_Fireplace1'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup({ actor = 1, actorFood = 0, forestWood = 5, configure }: {
  actor?: number
  actorFood?: number
  forestWood?: number
  configure?: (payer: PlayerState, state: GameState) => void
} = {}) {
  const session = createWorkSession({ seed: 2201, options: { playerCount: 3 }, configure: state => {
    state.round = 5
    state.currentPlayerIndex = actor
    state.players.forEach(player => {
      player.occupationPlayed = []
      player.minorPlayed = []
      Object.assign(player.resources, { wood: 0, food: 0, vegetable: 0, grain: 0 })
    })
    state.players[0]!.occupationPlayed = [CARD]
    state.players[actor]!.resources.food = actorFood
    state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = forestWood
    configure?.(state.players[actor]!, state)
  } })
  sessions.push(session)
  return session
}

function giveFireplaceAndVegetable(payer: PlayerState, state: GameState) {
  payer.improvements = [FIREPLACE]
  state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== FIREPLACE)
  payer.resources.vegetable = 1
}

function waitingRequest(response: SessionResponse) {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait') throw new Error(`expected a prompt, got ${response.interaction.stateId}`)
  return response.interaction
}

const isPaymentWindow = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' && response.interaction.promptKey === 'ui.interactionBeforeAnytime'

const promptedSeats = (responses: SessionResponse[]) =>
  responses.flatMap(response => response.interaction.stateId === 'wait' ? [response.interaction.playerIndex] : [])

function cookVegetable(session: GameSession, playerIndex: number): SessionResponse {
  const menu = waitingRequest(session.takeAnytimeAction(playerIndex, 'exchange'))
  expect(menu.playerIndex).toBe(playerIndex)
  const trade = (menu.request.options ?? []).find(option => option.sourceCard === FIREPLACE)
  expect(trade).toBeDefined()
  return session.resolveChoice(playerIndex, trade!.value)
}

function restore(session: GameSession, rewrite?: (snapshot: unknown) => void): GameSession {
  const snapshot = JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))
  rewrite?.(snapshot)
  const restored = new GameSession(rehydrateState(snapshot))
  sessions.push(restored)
  return restored
}

function storeMainPaymentOwner(snapshot: unknown, ownerId: string): void {
  const nodes: Array<{ id: string; data: { ownerPlayerId?: string; childrenIds?: string[]; params?: { payerId?: string } } }> = []
  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value)) return value.forEach(visit)
    const record = value as Record<string, unknown>
    if (typeof record.id === 'string' && record.data && typeof record.data === 'object') nodes.push(record as never)
    Object.values(record).forEach(visit)
  }
  visit(snapshot)
  const payments = nodes.filter(node => node.data.params?.payerId)
  expect(payments.length).toBeGreaterThan(0)
  const paymentIds = new Set(payments.map(node => node.id))
  const parents = nodes.filter(node => node.data.childrenIds?.some(id => paymentIds.has(id)))
  for (const node of [...payments, ...parents]) node.data.ownerPlayerId = ownerId
}

describe(`${CARD} payer owns the payment prompts`, () => {
  it('addresses the pre-payment window to the paying player, who cooks, pays and takes the wood', () => {
    const session = setup({ configure: giveFireplaceAndVegetable })
    const taken = session.takeAction(1, 'forest')
    expect(isPaymentWindow(taken)).toBe(true)
    expect(waitingRequest(taken).playerIndex).toBe(1)
    expect(session.resolveChoice(0, 'continue').ok).toBe(false)

    const cooked = cookVegetable(session, 1)
    expect(cooked.state.players[1]!.resources).toMatchObject({ food: 2, vegetable: 0 })
    expect(isPaymentWindow(cooked)).toBe(true)
    expect(waitingRequest(cooked).playerIndex).toBe(1)

    const paid = session.resolveChoice(1, 'continue')
    expect(paid.ok, paid.error).toBe(true)
    expect(paid.state.players[1]!.resources).toMatchObject({ food: 1, wood: 5 })
    expect(paid.state.players[0]!.resources.food).toBe(1)
    expect(readCardResourceStats(paid.state.players[0]!, CARD)?.gained).toEqual({ food: 1 })
    expect(readCardResourceStats(paid.state.players[1]!, CARD)).toBeUndefined()
    expect(promptedSeats([taken, cooked, paid])).not.toContain(0)
  })

  it('addresses the blocked payment and its undo to the payer after continuing without food', () => {
    const session = setup({ configure: giveFireplaceAndVegetable })
    const taken = session.takeAction(1, 'forest')
    expect(isPaymentWindow(taken)).toBe(true)

    const blocked = waitingRequest(session.resolveChoice(1, 'continue'))
    expect(blocked.playerIndex).toBe(1)
    expect(blocked.request.kind).toBe('engine-blocked')

    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.interaction.stateId).toBe('idle')
    expect(undone.state.currentPlayerIndex).toBe(1)
    expect(undone.state.actionSpaces.find(space => space.id === 'forest')!.takenBy ?? []).toEqual([])
    expect(undone.state.players.map(player => player.resources.food)).toEqual([0, 0, 0])
  })

  it('blocks the payer directly when no food can be raised, and the payer undoes it', () => {
    const session = setup()
    const blocked = waitingRequest(session.takeAction(1, 'forest'))
    expect(blocked.playerIndex).toBe(1)
    expect(blocked.request.kind).toBe('engine-blocked')

    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.interaction.stateId).toBe('idle')
    expect(undone.state.actionSpaces.find(space => space.id === 'forest')!.takenBy ?? []).toEqual([])
    expect(undone.state.players[0]!.resources.food).toBe(0)
  })

  it('continues a game restored at the payer window with the next payer command', () => {
    const original = setup({ configure: giveFireplaceAndVegetable })
    expect(isPaymentWindow(original.takeAction(1, 'forest'))).toBe(true)
    const restored = restore(original)

    const cooked = cookVegetable(restored, 1)
    expect(isPaymentWindow(cooked)).toBe(true)
    const paid = restored.resolveChoice(1, 'continue')
    expect(paid.ok, paid.error).toBe(true)
    expect(paid.state.players[1]!.resources).toMatchObject({ food: 1, wood: 5 })
    expect(paid.state.players[0]!.resources.food).toBe(1)
  })

  it('continues a retained game whose stored payment nodes still belong to the card owner', () => {
    const original = setup({ configure: giveFireplaceAndVegetable })
    expect(isPaymentWindow(original.takeAction(1, 'forest'))).toBe(true)
    const restored = restore(original, snapshot => storeMainPaymentOwner(snapshot, original.state.players[0]!.id))
    expect(waitingRequest(restored.getState()).playerIndex).toBe(0)

    const blocked = waitingRequest(restored.resolveChoice(0, 'continue'))
    expect(blocked.request.kind).toBe('engine-blocked')
    const undone = restored.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.interaction.stateId).toBe('idle')
    expect(undone.state.currentPlayerIndex).toBe(1)

    const retaken = restored.takeAction(1, 'forest')
    expect(isPaymentWindow(retaken)).toBe(true)
    expect(waitingRequest(retaken).playerIndex).toBe(1)
  })

  it('lets a payer with food pay without any window', () => {
    const session = setup({ actorFood: 2, configure: giveFireplaceAndVegetable })

    const result = session.takeAction(1, 'forest')

    expect(result.ok, result.error).toBe(true)
    expect(isPaymentWindow(result)).toBe(false)
    expect(result.state.players[1]!.resources).toMatchObject({ food: 1, wood: 5 })
    expect(result.state.players[0]!.resources.food).toBe(1)
  })

  it('charges the owner nothing for taking five wood', () => {
    const session = setup({ actor: 0, configure: giveFireplaceAndVegetable })

    const result = session.takeAction(0, 'forest')

    expect(result.ok, result.error).toBe(true)
    expect(isPaymentWindow(result)).toBe(false)
    expect(result.state.players[0]!.resources).toMatchObject({ food: 0, wood: 5 })
  })

  it('charges nothing for fewer than five wood', () => {
    const session = setup({ forestWood: 4, configure: giveFireplaceAndVegetable })

    const result = session.takeAction(1, 'forest')

    expect(result.ok, result.error).toBe(true)
    expect(isPaymentWindow(result)).toBe(false)
    expect(result.state.players[1]!.resources).toMatchObject({ food: 0, wood: 4 })
    expect(result.state.players[0]!.resources.food).toBe(0)
  })
})
