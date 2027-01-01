import { expect } from 'vitest'
import type { GameSession, SessionResponse } from '../../game/authoritative-session'
import { coverActionSpace } from '../../../shared/cards/action-space-cover'
import { irrigationMillIds } from '../../../shared/cards/major/supply'
import type { FarmTilePosition, GameState, PlayerState } from '../../../shared/contract/types'
import type { InitialStateOptions } from '../../../shared/session/state-bootstrap'
import { markAllWorkersUsed } from '../../../shared/domain/player'
import { choose } from './card-play-lifecycle'
import { createWorkSession } from './session-fixtures'

export const moorOptions: InitialStateOptions = {
  enableFarmersOfTheMoor: true,
  allowIncompleteFarmersOfTheMoorMinorDeal: true,
}

export const irrigationVariants = [
  ['Irrigation alone', {}],
  ['Irrigation with Farmers of the Moor', moorOptions],
] satisfies [string, InitialStateOptions][]

export const createIrrigationGame = (
  configure: (state: GameState, player: PlayerState) => void,
  options: InitialStateOptions = {},
): GameSession => createWorkSession({
  options: { enableIrrigation: true, ...options },
  configure: state => {
    for (const player of state.players) {
      player.resources.food = 20
      if (state.enableFarmersOfTheMoor) player.resources.fuel = 20
      if (player.farmTerrain) player.farmTerrain = []
    }
    configure(state, state.players[0]!)
  },
})

export const enterHarvestRound = (state: GameState, round = 4) => {
  state.round = round
  state.players.forEach(player => markAllWorkersUsed(state, player))
}

export const answerHarvest = (session: GameSession, started = session.performRoundEnd()): SessionResponse => {
  let response = started
  for (let step = 0; step < 20; step += 1) {
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId !== 'wait') return response
    const { request, playerIndex } = response.interaction
    if (request.kind === 'animal-reorg') return response
    if (request.kind === 'feed') response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
    else if (request.kind === 'heating') response = session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] })
    else if (request.kind === 'choice') response = session.resolveChoice(playerIndex, '__skip__')
    else throw new Error(`Unexpected harvest interaction: ${request.kind}`)
  }
  throw new Error('The harvest did not finish')
}

export const playFromHand = (session: GameSession, cardId: string): SessionResponse => {
  let response = session.takeAction(0, 'meeting-place')
  const inHand = () => response.state.players[0]!.minorHand.includes(cardId)
  for (const wanted of [(value: string) => value.startsWith('action-improvement-'), (value: string) => value === cardId]) {
    if (!inHand() || response.interaction.stateId !== 'wait') break
    const option = response.interaction.request.options?.find(({ value }) => wanted(value))
    if (option) response = choose(session, response, option.value)
  }
  expect(response.ok, response.error).toBe(true)
  const choosesPayment = response.interaction.stateId === 'wait' && response.interaction.promptKey === 'prompt.selectPayment'
  expect(inHand(), JSON.stringify(response.interaction)).toBe(choosesPayment)
  return response
}

export const mill = (name: string) => `Major_Irrigation_${name}Mill`
export const riverTile: FarmTilePosition = { row: 0, col: 4 }
export const canalsForLevel = (level: number) => ['H-1-4', 'V-0-4', 'H-0-4'].slice(0, level - 1)

export const space = (state: GameState, id: string) => state.actionSpaces.find(entry => entry.id === id)!
export const offerMills = (state: GameState, ...names: string[]) => {
  const others = (id: string) => !irrigationMillIds.includes(id)
  const cardIds = names.map(mill)
  if (state.majorImprovementSupply) {
    state.majorImprovementSupply = [
      ...state.majorImprovementSupply.filter(stack => others(stack.visibleId ?? '')),
      ...cardIds.map(id => ({ stackId: id, familyId: id, visibleId: id, cardIds: [id] })),
    ]
  }
  state.availableMajorImprovements = [...state.availableMajorImprovements.filter(others), ...cardIds]
}

export const ownMill = (
  state: GameState, seat: number, name: string, spaceId: string,
  { level = 1, tile = riverTile, goods }: { level?: number; tile?: FarmTilePosition; goods?: Record<string, number> } = {},
) => {
  const player = state.players[seat]!
  const cardId = mill(name)
  offerMills(state)
  player.improvements.push(cardId)
  player.playedCards.push(`major:${cardId}`)
  player.mills = [...player.mills ?? [], { cardId, ...tile }]
  player.canals = [...new Set([...player.canals ?? [], ...canalsForLevel(level)])]
  if (goods) player.cardStates[cardId] = { counters: { ...goods } }
  coverActionSpace(space(state, spaceId), cardId)
}
