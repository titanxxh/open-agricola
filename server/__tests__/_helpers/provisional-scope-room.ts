import assert from 'node:assert/strict'
import { GameSession, type SessionResponse } from '../../game/authoritative-session'

type Wait = Extract<SessionResponse['interaction'], { stateId: 'wait' }>

export const provisionalScopeSession = (): GameSession => {
  const game = new GameSession(563, undefined, { playerCount: 2 })
  for (const player of game.state.players) {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
    Object.assign(player.resources, { wood: 10, reed: 10 })
  }
  game.state.round = 6
  game.state.players[0]!.houseType = 'clay'
  game.state.players[0]!.minorPlayed = ['D014_HammerCrusher']
  Object.assign(game.state.players[0]!.resources, { clay: 5, reed: 2, stone: 2 })
  game.state.players[1]!.occupationPlayed = ['D128_BuildingTycoon']
  game.loadState(game.state)
  return game
}

export const waitOf = (response: SessionResponse, playerIndex: number, kind: Wait['request']['kind']): Wait => {
  assert.ok(response.ok, response.error)
  const interaction = response.interaction
  assert.equal(interaction.stateId, 'wait', `expected ${kind}`)
  if (interaction.stateId !== 'wait') throw new Error(`expected ${kind}`)
  assert.deepEqual({ playerIndex: interaction.playerIndex, kind: interaction.request.kind }, { playerIndex, kind })
  return interaction
}

export const provisionalScopeCommands = (game: GameSession): Array<() => SessionResponse> => [
  () => game.takeAction(0, 'house-redevelopment'),
  () => {
    const request = waitOf(game.getState(), 0, 'choice').request
    if (request.kind !== 'choice') throw new Error('expected a construct choice')
    return game.resolveChoice(0, request.options.find(option => option.value !== '__skip__')!.value)
  },
  () => {
    const request = waitOf(game.getState(), 0, 'farm-select').request
    if (request.kind !== 'farm-select') throw new Error('expected a room choice')
    return game.commitSelectionChoice(0, { rooms: [request.farm.selectableTiles[0]!] })
  },
  () => game.resolveChoice(waitOf(game.getState(), 0, 'confirm-player-switch').playerIndex, 'confirm'),
]

export const finishProvisionalScope = (session: GameSession): void => {
  let response = session.resolveChoice(1, '__skip__')
  while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-player-switch') {
    response = session.resolveChoice(response.interaction.playerIndex, 'confirm')
  }
  assert.ok(response.ok, response.error)
  assert.equal(response.state.players[0]!.rooms, 2)
  assert.deepEqual([response.state.players[0]!.resources.clay, response.state.players[0]!.resources.reed, response.state.players[0]!.resources.stone], [7, 3, 2])
  assert.equal(response.state.log.filter(entry => entry.key === 'log.provisionalContinuationRollback').length, 1)
}
