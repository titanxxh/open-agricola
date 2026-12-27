import '../../shared/cards/register-all'
import { afterEach, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { restoreSession } from './_helpers/card-play-lifecycle'
import { confirmNextPlayer } from './_helpers/pending-confirms'
import { cardSession, disposeCardSessions, offersCard, ok, settle, skip, waiting } from './_helpers/single-card-session'
import { openRound } from './_helpers/whole-round'

const id = 'H130_CrownPrince'
afterEach(disposeCardSessions)

const finalRound = (configure: (player: PlayerState, state: GameState) => void = () => {}, round = 13) => {
  const session = cardSession({ round }, (player, state) => {
    player.occupationPlayed = [id]
    for (const seat of state.players) Object.assign(seat.resources, { food: 30, clay: 5, reed: 5 })
    configure(player, state)
  })
  return { session, response: openRound(session) }
}
const royal = (state: GameState) => state.roundActionOrder.slice(10, 14)
const usedBy = (state: GameState, seat = 0) => {
  const { id: playerId } = state.players[seat]!
  return state.actionSpaces.flatMap(space => space.takenBy.filter(entry => entry.playerId === playerId).map(({ workerId }) => ({ space: space.id, workerId })))
}
const answer = (session: GameSession, response: SessionResponse, leave: readonly string[] = []): SessionResponse => {
  const { playerIndex, request } = waiting(response)
  if (request.kind === 'farm-select') return settle(session, ok(session.commitSelectionChoice(playerIndex, { tile: request.farm.selectableTiles![0]! } as never)))
  const options = (request.options ?? []).filter(option => !option.disabled)
  const next = options.find(({ value, labelKey }) => value !== '__skip__' && !leave.some(space => labelKey === `actions.${space}.name`)) ?? options[0]!
  return settle(session, ok(session.resolveChoice(playerIndex, next.value)))
}
const useAll = (session: GameSession, opened: SessionResponse): SessionResponse => {
  let response = opened
  for (let step = 0; step < 30 && response.interaction.stateId === 'wait' && response.interaction.playerIndex === 0
    && response.interaction.request.kind !== 'confirm-next-player'; step += 1) response = answer(session, response)
  return response
}
const playOut = (session: GameSession, opened: SessionResponse): number[] => {
  const seats: number[] = []
  let response = opened
  for (const space of ['forest', 'clay-pit', 'reed-bank', 'fishing', 'day-laborer', 'grain-seeds']) {
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-next-player') response = settle(session, ok(confirmNextPlayer(session)))
    if (response.state.round !== 14 || response.state.roundPhase !== 'work' || response.interaction.stateId === 'wait') break
    const seat = response.state.currentPlayerIndex
    seats.push(seat)
    response = settle(session, ok(session.takeAction(seat, space)))
  }
  return seats
}

it('uses all four spaces with one person before the work phase and then sits the phase out', () => {
  const { session, response } = finalRound()
  expect(offersCard(response, id)).toBe(true)
  const used = useAll(session, response)
  const newborns = new Set(used.state.players[0]!.workers.filter(({ isNewborn }) => isNewborn).map(worker => worker.id))
  const spaces = usedBy(used.state).filter(({ workerId }) => !newborns.has(workerId))
  expect(newborns.size).toBe(1)
  expect(spaces.map(({ space }) => space).toSorted()).toEqual(royal(used.state).toSorted())
  expect(new Set(spaces.map(({ workerId }) => workerId)).size).toBe(1)
  const started = used.state.events.findIndex(event => event.type === 'work.started' && event.round === 14)
  const placed = used.state.events.findIndex(event => event.type === 'worker.placed' && event.round === 14)
  expect(placed).toBeGreaterThan(-1)
  expect(started).toBeGreaterThan(placed)
  expect(session.takeAction(0, 'forest').ok).toBe(false)
  expect(playOut(session, used)).toEqual([1, 1])
  expect(session.getState().interaction.stateId).toBe('gameover')
})

it('names each space in the menu and lets the player pick the order after a reload', () => {
  const { session, response } = finalRound()
  const restored = restoreSession((answer(session, response), session))
  const menu = waiting(restored.getState()).request.options ?? []
  expect(menu.length).toBeGreaterThan(1)
  const last = menu.at(-1)!
  let current = settle(restored, ok(restored.resolveChoice(0, last.value)))
  expect(usedBy(current.state).map(({ space }) => space)).toEqual([last.value])
  while (current.interaction.stateId === 'wait' && current.interaction.request.options?.every(({ value }) => value !== '__skip__')) current = answer(restored, current)
  const next = (waiting(current).request.options ?? []).filter(({ value }) => value !== '__skip__')
  for (const { labelKey } of next) expect(royal(current.state).map(space => `actions.${space}.name`)).toContain(labelKey)
  expect(next.map(({ labelKey }) => labelKey)).not.toContain(`actions.${last.value}.name`)
  restored.dispose()
})

it('leaves out a space another player took before the work phase', () => {
  const session = cardSession({ round: 13 }, (player, state) => {
    player.occupationPlayed = ['C125_Nightworker']
    state.players[1]!.occupationPlayed = [id]
    for (const seat of state.players) Object.assign(seat.resources, { food: 30, clay: 5, reed: 5 })
    state.actionSpaces.find(space => space.id === 'eastern-quarry')!.resources.stone = 1
  })
  const opened = openRound(session)
  expect(offersCard(opened, 'C125_Nightworker')).toBe(true)
  const placing = answer(session, opened)
  const prince = settle(session, ok(session.resolveChoice(0, 'eastern-quarry')))
  expect(waiting(placing).request.options?.map(({ value }) => value)).toContain('eastern-quarry')
  expect(waiting(prince)).toMatchObject({ playerIndex: 1, sourceCard: id })
  const spaces = waiting(answer(session, prince)).request.options?.map(({ value }) => value)
  expect(spaces).toContain('cultivation')
  expect(spaces).not.toContain('eastern-quarry')
})

it('may stop after one space, which still ends the work phase for the player', () => {
  const { session, response } = finalRound()
  let current = answer(session, response)
  const first = (waiting(current).request.options ?? []).find(({ value }) => value.includes('quarry'))?.value ?? 'eastern-quarry'
  current = settle(session, ok(session.resolveChoice(0, first)))
  current = skip(session, current)
  expect(usedBy(current.state).map(({ space }) => space)).toEqual([first])
  expect(playOut(session, current)).toEqual([1, 1])
})

it.each(['eastern-quarry', 'farm-redevelopment'])('ends the work phase even when its person is recalled, starting with %s', first => {
  const { session, response } = finalRound(player => {
    player.minorPlayed = ['F025_SlapdashRenovation']
    player.resources.clay = 10
  })
  answer(session, response)
  let current = settle(session, ok(session.resolveChoice(0, first)))
  let recalled = false
  for (let step = 0; step < 30 && current.interaction.stateId === 'wait' && current.interaction.playerIndex === 0
    && current.interaction.request.kind !== 'confirm-next-player'; step += 1) {
    recalled ||= offersCard(current, 'F025_SlapdashRenovation')
    const redevelop = current.interaction.request.options?.find(({ value, labelKey }) => value !== '__skip__' && labelKey === 'actions.farm-redevelopment.name')
    current = redevelop ? settle(session, ok(session.resolveChoice(0, redevelop.value))) : answer(session, current)
  }
  expect(recalled).toBe(true)
  expect(usedBy(current.state).map(({ space }) => space)).not.toContain('farm-redevelopment')
  expect(playOut(session, current)).toEqual([1, 1])
  expect(session.getState().interaction.stateId).toBe('gameover')
})

it('plays the round normally when the player declines', () => {
  const { session, response } = finalRound()
  const declined = skip(session, response)
  expect(usedBy(declined.state)).toEqual([])
  expect(playOut(session, declined)).toEqual([0, 1, 0, 1])
})

it('is offered only before round 14', () => {
  expect(offersCard(finalRound(() => {}, 12).response, id)).toBe(false)
})

it('does nothing for a player without the card', () => {
  expect(offersCard(finalRound(player => { player.occupationPlayed = [] }).response, id)).toBe(false)
})

it('asks nothing when no person is left to place', () => {
  const { response } = finalRound(player => { player.workers = player.workers.map(worker => ({ ...worker, isActive: false })) })
  expect(offersCard(response, id)).toBe(false)
})
