import { expect } from 'vitest'
import type { GameState, PlayerState, Resource } from '../../../shared/contract/types'
import { markAllWorkersUsed } from '../../../shared/domain/player'
import { GameSession, type SessionResponse } from '../../game/authoritative-session'
import { autoAdvanceRoundEnd } from './round-end'
import { createWorkSession, revealRoundSpaces } from './session-fixtures'

type Goods = Partial<Record<keyof Resource, number>>
type Offer = { value: string; gained?: Goods; paid?: Goods }

export type SingleCardSetup = {
  players?: number
  round?: number
  reveal?: string[]
  moor?: boolean
}

const NO_GOODS: Goods = {
  food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0,
}
const openSessions: GameSession[] = []

export const disposeCardSessions = (): void => openSessions.splice(0).forEach(session => session.dispose())

export const cardSession = (
  { players = 2, round = 1, reveal = [], moor = false }: SingleCardSetup,
  configure: (player: PlayerState, state: GameState) => void,
): GameSession => {
  const session = createWorkSession({
    options: {
      playerCount: players,
      ...(moor ? { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true } : {}),
    },
    configure: state => {
      state.round = round
      revealRoundSpaces(state, ...reveal)
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, NO_GOODS, moor ? { horse: 0, fuel: 0 } : {})
        player.pastures = [{ id: `pasture-${player.id}`, tiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }, { row: 1, col: 3 }, { row: 1, col: 4 }], animalType: null, animalCount: 0 }]
      }
      configure(state.players[0]!, state)
    },
  })
  openSessions.push(session)
  return session
}

export const stock = (state: GameState, spaceId: string, goods: Goods): void => {
  Object.assign(state.actionSpaces.find(space => space.id === spaceId)!.resources, goods)
}

export const occupy = (state: GameState, seat: number, ...spaceIds: string[]): void => {
  const player = state.players[seat]!
  for (const spaceId of spaceIds) {
    state.actionSpaces.find(space => space.id === spaceId)!.takenBy.push({ playerId: player.id, workerId: player.workers[0]!.id })
  }
}

export const ok = (response: SessionResponse): SessionResponse => {
  expect(response.ok, response.error).toBe(true)
  return response
}

export const goodsOf = (response: SessionResponse, seat = 0): Resource => response.state.players[seat]!.resources

export const storedOn = (response: SessionResponse, cardId: string, resource: keyof Resource, seat = 0): number =>
  response.state.players[seat]!.cardStates[cardId]?.counters?.[resource] ?? 0

export const offers = (response: SessionResponse): Offer[] => response.interaction.stateId === 'wait'
  ? (response.interaction.request.options ?? []).map(option => ({
      value: option.value,
      gained: option.effectPreview?.resourcesGained,
      paid: option.effectPreview?.resourcesPaid,
    }))
  : []

const matches = (goods: Goods | undefined, wanted: Goods | undefined): boolean =>
  wanted === undefined || Object.entries(wanted).every(([key, amount]) => goods?.[key as keyof Resource] === amount)

export const pick = (session: GameSession, response: SessionResponse, wanted: Omit<Offer, 'value'>): SessionResponse => {
  const offer = offers(response).find(entry => matches(entry.gained, wanted.gained) && matches(entry.paid, wanted.paid))
  expect(offer, JSON.stringify(response.interaction)).toBeDefined()
  if (response.interaction.stateId !== 'wait') return response
  return settle(session, ok(session.resolveChoice(response.interaction.playerIndex, offer!.value)))
}

export const skip = (session: GameSession, response: SessionResponse): SessionResponse => {
  expect(offers(response).map(offer => offer.value)).toContain('__skip__')
  if (response.interaction.stateId !== 'wait') return response
  return settle(session, ok(session.resolveChoice(response.interaction.playerIndex, '__skip__')))
}

export const settle = (session: GameSession, response: SessionResponse): SessionResponse => {
  let current = response
  while (current.interaction.stateId === 'wait') {
    const { playerIndex, request } = current.interaction
    if (request.kind === 'animal-reorg') current = ok(session.resolveChoice(playerIndex, 'confirm', { zones: request.zones }))
    else if (request.kind === 'confirm-player-switch') current = ok(session.resolveChoice(request.fromPlayerIndex, 'confirm'))
    else break
  }
  return current
}

export const use = (session: GameSession, spaceId: string, seat = 0): SessionResponse =>
  settle(session, ok(session.takeAction(seat, spaceId)))

export const scheduled = (response: SessionResponse, cardId: string): [number, Goods][] => response.state.futureMeeples
  .filter(entry => entry.cardId === cardId)
  .map((entry): [number, Goods] => [entry.round, entry.resources ?? {}])
  .sort(([left], [right]) => left - right)

export const endRound = (
  session: GameSession,
  onChoice?: NonNullable<Parameters<typeof autoAdvanceRoundEnd>[1]>['onChoice'],
): SessionResponse => {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  return autoAdvanceRoundEnd(session, onChoice ? { onChoice } : {})
}

export const waiting = (response: SessionResponse) => {
  expect(response.interaction.stateId, JSON.stringify(response.interaction)).toBe('wait')
  if (response.interaction.stateId !== 'wait') throw new Error('expected a pending choice')
  return response.interaction
}

export const offersCard = (response: SessionResponse, cardId: string): boolean => response.interaction.stateId === 'wait'
  && (response.interaction.sourceCard === cardId
    || (response.interaction.request.options ?? []).some(option => option.sourceCard === cardId || option.value === cardId))

export const accept = (session: GameSession, response: SessionResponse): SessionResponse => {
  const { playerIndex, request } = waiting(response)
  const option = request.options?.find(entry => !entry.disabled && !['__skip__', '__pass__', '__done__'].includes(entry.value))
  expect(option, JSON.stringify(request)).toBeDefined()
  return settle(session, ok(session.resolveChoice(playerIndex, option!.value)))
}

export const select = (
  session: GameSession, response: SessionResponse, payload: Parameters<GameSession['commitSelectionChoice']>[1],
): SessionResponse => settle(session, ok(session.commitSelectionChoice(waiting(response).playerIndex, payload)))

export const anytime = (session: GameSession, id: string, seat = 0): SessionResponse =>
  settle(session, ok(session.takeAnytimeAction(seat, id)))

export const anytimeIds = (response: SessionResponse): string[] => response.interaction.anytimeActions.map(action => action.id)

const foodRate = ({ effectPreview }: { effectPreview?: { resourcesPaid?: Goods; resourcesGained?: Goods } }): number =>
  (effectPreview?.resourcesGained?.food ?? 0) / Math.max(1, ...Object.values(effectPreview?.resourcesPaid ?? {}))

export const turnIntoFood = (session: GameSession, goods: Goods, seat = 0): SessionResponse => {
  const menu = ok(session.takeAnytimeAction(seat, 'exchange'))
  const trades = Object.entries(goods).map(([good, amount]) => {
    const option = (waiting(menu).request.options ?? []).filter(entry => entry.value.startsWith('trade:')
      && Object.keys(entry.effectPreview?.resourcesPaid ?? {}).join() === good && foodRate(entry) > 0).toSorted((left, right) => foodRate(right) - foodRate(left))[0]
    expect(option, JSON.stringify(menu.interaction)).toBeDefined()
    return `${option!.value.split(':')[1]}=${amount}`
  })
  return settle(session, ok(session.resolveChoice(seat, `bulk:${trades.join(',')}`)))
}

export const bake = (session: GameSession, breads: Record<string, number>, seat = 0): SessionResponse => {
  const menu = ok(session.takeAction(seat, 'grain-utilization'))
  if (goodsOf(menu, seat).grain === 0) return menu
  return ok(session.resolveChoice(seat, `bulk:${Object.entries(breads).map(([cardId, count]) => `${cardId}=${count}`).join(',')}`))
}

export const feedingOf = (session: GameSession, seat = 0): SessionResponse => {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  let response = ok(session.performRoundEnd())
  for (let step = 0; step < 20; step += 1) {
    const { playerIndex, request } = waiting(response)
    if (request.kind === 'feed' && playerIndex === seat) return response
    response = ok(request.kind === 'feed'
      ? session.resolveChoice(playerIndex, 'confirm', { selections: [] })
      : session.resolveChoice(playerIndex, '__skip__'))
  }
  throw new Error('feeding did not open')
}

export const field = (row: number, col: number, crop?: 'grain' | 'vegetable', remaining = 1): PlayerState['fields'][number] =>
  ({ row, col, stacks: crop ? [{ kind: crop, remaining }] : [] })

export const graze = (player: PlayerState, animal: 'sheep' | 'boar' | 'cattle', count: number): void => {
  player.resources[animal] = count
  Object.assign(player.pastures[0]!, { animalType: animal, animalCount: count })
}

export const playMinor = (session: GameSession, cardId: string, seat = 0): SessionResponse => {
  let response = ok(session.takeAction(seat, 'meeting-place'))
  for (let step = 0; step < 4 && response.state.players[seat]!.minorHand.includes(cardId); step += 1) {
    if (response.interaction.stateId !== 'wait' || response.interaction.sourceCard === cardId) break
    const options = response.interaction.request.options ?? []
    const next = options.find(option => option.value === cardId) ?? options.find(option => option.value.startsWith('action-improvement-'))
    if (!next) break
    response = ok(session.resolveChoice(seat, next.value))
  }
  return response
}

export const stackOn = (response: SessionResponse, cardId: string, seat = 0): unknown[] =>
  response.state.players[seat]!.cardStates[cardId]?.stack ?? []

export const bonusPointsOn = (response: SessionResponse, cardId: string, seat = 0): number =>
  response.state.players[seat]!.cardStates[cardId]?.counters?.bonusVp ?? 0

export const nextTurn = (session: GameSession, response: SessionResponse, spaceId: string): SessionResponse => {
  const { request } = waiting(response)
  if (request.kind !== 'confirm-next-player') throw new Error(`expected the end of a turn, got ${request.kind}`)
  ok(session.resolveChoice(request.nextPlayerIndex, 'confirm'))
  return use(session, spaceId, request.nextPlayerIndex)
}
