import type {
  ActionDefinition,
  ActionFlow,
  FutureMeepleResourceMap,
  FutureMeepleRequest,
  GameState,
} from '../../../contract/types'
import type { EventSink } from '../../../contract/events'
import { countCanalsLeftInSupply } from '../../../domain/canals'
import { getCardFutureRoundFoodBonuses } from '../../../cards/card-rule-contributions'
import { describeFutureSchedule, normalizeFutureSchedule } from '../../future-schedule'

export const futureMeeplesNode = (request?: FutureMeepleRequest): Extract<ActionFlow, { type: 'leaf' }> => ({
  type: 'leaf',
  actionId: 'future-meeples',
  ...(request ? { params: { __futureMeepleRequest: request } } : {}),
})

export const queueFutureMeeples = (
  state: GameState,
  request: FutureMeepleRequest,
) => {
  state.pendingFutureMeeples = [...state.pendingFutureMeeples, request]
}

export const queueFutureMeeplesFlow = (
  state: GameState,
  request: FutureMeepleRequest,
): ActionFlow => {
  queueFutureMeeples(state, request)
  return { ...futureMeeplesNode(), params: { __queuedFutureMeepleRequest: request } }
}

export const removeFutureMeeples = (
  state: GameState,
  filter: { playerId: string; cardId: string; rounds?: number[] },
): void => {
  state.futureMeeples = state.futureMeeples.filter((entry) => {
    if (entry.playerId !== filter.playerId || entry.cardId !== filter.cardId) return true
    if (filter.rounds && !filter.rounds.includes(entry.round)) return true
    return false
  })
}

export const buildFutureEntries = (
  baseRound: number,
  items: { offset: number; resources: FutureMeepleResourceMap }[],
): { round: number; resources: FutureMeepleResourceMap }[] =>
  items.map(({ offset, resources }) => ({ round: baseRound + offset, resources }))

export const resolveFutureMeepleRequests = (state: GameState, eventSink?: EventSink) => {
  if (state.pendingFutureMeeples.length === 0) return
  const requests = [...state.pendingFutureMeeples]
  state.pendingFutureMeeples = []
  const nextEntries = [...state.futureMeeples]
  const uniqueId = (baseId: string) => {
    let id = baseId
    let occurrence = 1
    while (nextEntries.some(entry => entry.id === id)) id = `${baseId}-${occurrence++}`
    return id
  }
  requests.forEach((request, requestIndex) => {
    const queuedEntries: { round: number; resources?: FutureMeepleResourceMap; roomType?: NonNullable<GameState['futureMeeples'][number]['roomType']> }[] = []
    const foodRounds: number[] = []
    for (const entry of normalizeFutureSchedule(state.round, request)) {
      const { round, resources, roomType, actionContext } = entry
      queuedEntries.push({ round, ...(Object.keys(resources).length ? { resources } : {}), ...(roomType ? { roomType } : {}) })
      if ((resources.food ?? 0) > 0) foodRounds.push(round)
      nextEntries.push({
        id: uniqueId(`${request.cardId}-${request.playerId}-${round}-${requestIndex}`),
        cardId: request.cardId,
        playerId: request.playerId,
        round,
        actionId: state.roundActionOrder[round - 1] ?? null,
        resources,
        ...(roomType ? { roomType } : {}),
        ...(actionContext ? { actionContext } : {}),
      })
    }
    if (queuedEntries.length > 0) {
      eventSink?.emit<'futureMeeple.queued'>({
        type: 'futureMeeple.queued',
        playerId: request.playerId,
        cardId: request.cardId,
        sourceCardId: request.cardId,
        entries: queuedEntries,
        ...(request.sourceSummary ? { sourceSummary: request.sourceSummary } : {}),
      })
    }
    const player = request.fromPlayerSupply || foodRounds.length === 0 ? undefined : state.players.find(candidate => candidate.id === request.playerId)
    for (const bonus of player ? getCardFutureRoundFoodBonuses(player) : []) {
      for (const round of foodRounds) {
        nextEntries.push({
          id: uniqueId(`${bonus.cardId}-${request.playerId}-${round}-${requestIndex}`),
          cardId: bonus.cardId,
          playerId: request.playerId,
          round,
          actionId: state.roundActionOrder[round - 1] ?? null,
          resources: { food: bonus.food },
        })
      }
      eventSink?.emit<'futureMeeple.queued'>({
        type: 'futureMeeple.queued',
        playerId: request.playerId,
        cardId: bonus.cardId,
        sourceCardId: bonus.cardId,
        entries: foodRounds.map(round => ({ round, resources: { food: bonus.food } })),
      })
    }
  })
  state.futureMeeples = nextEntries
}

const canSchedule = (state: GameState, request?: FutureMeepleRequest) => {
  const requests = request ? [...state.pendingFutureMeeples, request] : state.pendingFutureMeeples
  const canals = requests.flatMap(item => normalizeFutureSchedule(state.round, item))
    .reduce((sum, entry) => sum + (entry.resources.canal ?? 0), 0)
  return canals === 0 || canals <= countCanalsLeftInSupply(state)
}

export const futureMeeplesAction: ActionDefinition = {
  id: 'future-meeples',
  nameKey: 'actions.future-meeples.name',
  descriptionKey: 'actions.future-meeples.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, _player, context) =>
    canSchedule(state, context?.params?.__futureMeepleRequest as FutureMeepleRequest | undefined),
  previewEffect: ({ state, params }) => {
    const inline = params?.__futureMeepleRequest as FutureMeepleRequest | undefined
    const queued = params?.__queuedFutureMeepleRequest as FutureMeepleRequest | undefined
    const request = inline ?? (queued && state.pendingFutureMeeples.some((candidate) => JSON.stringify(candidate) === JSON.stringify(queued)) ? queued : undefined)
    return request ? describeFutureSchedule(state.round, request) : undefined
  },
  execute: ({ state, params, eventSink }) => {
    const inlineRequest = params?.__futureMeepleRequest as FutureMeepleRequest | undefined
    if (!canSchedule(state, inlineRequest)) return { type: 'fail', errorKey: 'TOO_MANY_CANALS' }
    if (inlineRequest) {
      queueFutureMeeples(state, inlineRequest)
    }
    resolveFutureMeepleRequests(state, eventSink)
    return { type: 'ok' }
  },
}
