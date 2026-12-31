import type { GameState, PlayerState, Worker } from '../contract/types'
import { getCardHeldWorkerIds, getWorkersHeldOnCard, holdWorkersOnCard } from '../cards/helpers/card-held-workers'
import { findActionSpaceById, findActionSpaceByWorker, releaseWorkerFromBoard } from './space'

export type PlayerQueryState = Pick<GameState, 'players'>

export const roundWorkOrderStartIdx = (state: Pick<GameState, 'players' | 'roundFirstPlayerId'>): number => {
  const frozen = state.players.findIndex(player => player.id === state.roundFirstPlayerId)
  return frozen < 0 ? Math.max(0, state.players.findIndex(player => player.startPlayer)) : frozen
}

export const activeWorkSnakeOpening = (state: Pick<GameState, 'enableSnakeOpening' | 'round' | 'roundPhase' | 'snakeOpening'>) =>
  state.enableSnakeOpening && state.round === 1 && state.roundPhase === 'work' ? state.snakeOpening : null

export const findPlayerById = (
  state: PlayerQueryState,
  playerId: unknown,
): PlayerState | undefined =>
  typeof playerId === 'string'
    ? state.players.find((player) => player.id === playerId)
    : undefined

export const findPlayerIndexById = (
  state: PlayerQueryState,
  playerId: unknown,
): number =>
  typeof playerId === 'string'
    ? state.players.findIndex((player) => player.id === playerId)
    : -1

export const hasPlayer = (
  state: PlayerQueryState,
  playerId: unknown,
): boolean =>
  findPlayerById(state, playerId) !== undefined

export const getPlayedCardKeys = (
  p: Pick<PlayerState, 'improvements' | 'minorPlayed' | 'occupationPlayed' | 'improvementTypeOverrides'>,
): string[] => [
  ...p.improvements.map((id) => `${p.improvementTypeOverrides?.[id] ?? 'major'}:${id}`),
  ...p.minorPlayed.map((id) => `minor:${id}`),
  ...p.occupationPlayed.map((id) => `occupation:${id}`),
]

export const clearImprovementTypeOverride = (player: PlayerState, cardId: string): void => {
  if (!player.improvementTypeOverrides?.[cardId]) return
  const remaining = { ...player.improvementTypeOverrides }
  delete remaining[cardId]
  player.improvementTypeOverrides = remaining
}

export const familySize = (p: PlayerState): number =>
  (p.workers ?? []).filter(w => w.isActive).length

export const getFamilyTokenLimit = (p: PlayerState): number =>
  (p.workers ?? []).filter(w => !w.removedFromSupply).length

export const inactiveWorkersInSupply = (p: PlayerState): Worker[] =>
  (p.workers ?? []).filter(w => !w.isActive && !w.removedFromSupply && !w.supplyUse)

export const hasInactiveWorkerInSupply = (p: PlayerState): boolean =>
  inactiveWorkersInSupply(p).length > 0

export const newbornCount = (p: PlayerState): number =>
  (p.workers ?? []).filter(w => w.isActive && w.isNewborn).length

export const activeWorkers = (p: PlayerState): Worker[] =>
  (p.workers ?? []).filter(w => w.isActive)

export const isWorkerOnAnySpace = (
  state: GameState,
  playerId: string,
  workerId: string,
): boolean =>
  findActionSpaceByWorker(state, playerId, workerId) !== undefined

export const workersAtHome = (state: GameState, p: PlayerState): Worker[] => {
  const held = getCardHeldWorkerIds(p)
  return activeWorkers(p).filter(
    (w) => !isWorkerOnAnySpace(state, p.id, w.id) && !held.has(w.id),
  )
}

export const availableWorkers = (state: GameState, p: PlayerState): Worker[] => {
  const held = getCardHeldWorkerIds(p)
  return (p.workers ?? []).filter((worker) =>
    (worker.isActive || worker.supplyUse?.status === 'temporary') &&
    !worker.isNewborn &&
    !isWorkerOnAnySpace(state, p.id, worker.id) &&
    !held.has(worker.id),
  )
}

export const workersAvailable = (state: GameState, p: PlayerState): number =>
  availableWorkers(state, p).length

export const smallestAvailableWorker = (
  state: GameState,
  p: PlayerState,
): Worker | null => {
  const available = availableWorkers(state, p)
  if (available.length === 0) return null
  return [...available].sort((a, b) => Number(a.id) - Number(b.id))[0]
}

export const findFirstNewborn = (p: PlayerState): Worker | null =>
  p.workers.find(w => w.isActive && w.isNewborn) ?? null

export const promoteNewborn = (state: GameState, player: PlayerState, worker: Worker): void => {
  if (!worker.isActive || !worker.isNewborn) return
  worker.isNewborn = false
  releaseWorkerFromBoard(state, player.id, worker.id)
  for (const cardId of Object.keys(player.cardStates ?? {})) {
    const held = getWorkersHeldOnCard(player, cardId)
    if (held.includes(worker.id)) holdWorkersOnCard(player, cardId, held.filter(id => id !== worker.id))
  }
}

export const activateSmallestInactive = (p: PlayerState): Worker | null => {
  const next = inactiveWorkersInSupply(p)[0]
  if (!next) return null
  next.isActive = true
  next.isNewborn = true
  return next
}

const TEST_SINK_SPACE_ID = '__test-worker-sink__'

const ensureTestSink = (state: GameState): import('../contract/types').ActionSpace => {
  let sink = findActionSpaceById(state, TEST_SINK_SPACE_ID)
  if (sink) return sink
  sink = {
    id: TEST_SINK_SPACE_ID,
    nameKey: 'test.sink.name',
    descriptionKey: 'test.sink.description',
    roundAvailable: 1,
    gainPerRound: {},
    canBeExecutedByPlayer: () => false,
    execute: () => ({ type: 'ok' }),
    resources: {
      wood: 0, clay: 0, reed: 0, stone: 0, food: 0,
      grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
    },
    takenBy: [],
  } as import('../contract/types').ActionSpace
  state.actionSpaces.push(sink)
  return sink
}

export const markAllWorkersUsed = (state: GameState, p: PlayerState): void => {
  const sink = ensureTestSink(state)
  for (const w of p.workers ?? []) {
    if (!w.isActive) continue
    const onAny = findActionSpaceByWorker(state, p.id, w.id) !== undefined
    if (!onAny) {
      sink.takenBy.push({ playerId: p.id, workerId: w.id })
    }
  }
}

export const setActiveWorkerCount = (p: PlayerState, n: number): void => {
  const ws = (p.workers ?? []).slice().sort((a, b) => Number(a.id) - Number(b.id))
  for (let i = 0; i < ws.length; i += 1) {
    const w = ws[i]!
    w.isActive = i < n
    if (!w.isActive) w.isNewborn = false
  }
}

export const setWorkersAtHome = (
  state: GameState,
  p: PlayerState,
  n: number,
): void => {
  const active = (p.workers ?? []).filter(w => w.isActive)
  const toPlace = Math.max(0, active.length - n)
  if (toPlace <= 0) return
  const sink = ensureTestSink(state)
  let placed = 0
  for (const w of active) {
    if (placed >= toPlace) break
    const already = findActionSpaceByWorker(state, p.id, w.id) !== undefined
    if (already) continue
    sink.takenBy.push({ playerId: p.id, workerId: w.id })
    placed += 1
  }
}

export const setNewbornCount = (p: PlayerState, n: number): void => {
  const active = (p.workers ?? [])
    .filter(w => w.isActive)
    .sort((a, b) => Number(a.id) - Number(b.id))
  for (let i = 0; i < active.length; i += 1) {
    active[i]!.isNewborn = i < n
  }
}
