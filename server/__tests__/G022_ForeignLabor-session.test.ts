import { expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { PlayerState } from '../../shared/contract/types'
import { inactiveWorkersInSupply, markAllWorkersUsed, setActiveWorkerCount } from '../../shared/domain/player'
import { reserveSupplyWorker } from '../../shared/domain/supply-workers'
import { mixedSession } from './_helpers/classic-mixed-session'
import { choose, playImprovement, restoreSession } from './_helpers/card-play-lifecycle'
import { confirmTurns } from './_helpers/classic-fl'
import { offers, ok } from './_helpers/single-card-session'
import { chooseSupplyWorkerTurn } from './_helpers/supply-worker-turn'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const id = 'G022_ForeignLabor'
const STATUE = 'H036_MadonnaStatue'
const plannedRounds = (player: PlayerState) => {
  const facts = player.cardStates[id]?.extraData ?? {}
  return [0, 1, 2].filter(slot => player.workers.some(worker => worker.id === facts[`worker${slot}`] && worker.supplyUse?.sourceCard === id))
    .map(slot => facts[`round${slot}`])
}

it.each([
  [5, 2, [6, 8, 10]], [6, 2, [8, 10, 12]], [11, 2, [12, 14]], [13, 2, [14]], [14, 2, []], [5, 4, [6]],
])('in round %i with %i people it can reserve rounds %j', (round, family, rounds) => {
  const session = mixedSession(round, (_, player) => {
    player.minorHand = [id]
    player.houseType = 'stone'
    setActiveWorkerCount(player, family)
  })
  let response = playImprovement(session, id)
  for (const _ of rounds) response = ok(resolveNonSkipChoice(session, response))
  const player = response.state.players[0]!
  expect(response.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(plannedRounds(player)).toEqual(rounds)
  expect(inactiveWorkersInSupply(player)).toHaveLength(5 - family - rounds.length)
})

it('may leave out a round', () => {
  const session = mixedSession(5, (_, player) => {
    player.minorHand = [id]
    player.houseType = 'stone'
  })
  let response = playImprovement(session, id)
  response = ok(resolveNonSkipChoice(session, response))
  response = ok(resolveSkipChoice(session, response))
  response = ok(resolveNonSkipChoice(session, response))
  expect(plannedRounds(response.state.players[0]!)).toEqual([6, 10])
})

it('needs a stone house', () => {
  const session = mixedSession(5, (_, player) => {
    player.minorHand = [id]
    player.houseType = 'clay'
  })
  const response = session.takeAction(0, 'major-improvement')
  expect(offers(response).some(({ value }) => value === id)).toBe(false)
  expect(response.state.players[0]!.minorPlayed).not.toContain(id)
})

const reserved = (flagged: boolean, statue = false) => mixedSession(5, (state, player) => {
  player.minorPlayed = [id]
  player.houseType = 'stone'
  const extraData = Object.fromEntries([6, 8, 10].flatMap((round, slot) =>
    [[`round${slot}`, round], [`worker${slot}`, reserveSupplyWorker(player, id)!.id]]))
  player.cardStates[id] = { flagged, extraData }
  for (const actor of state.players) actor.resources.food = 40
  if (!statue) return
  player.minorHand = [STATUE]
  player.improvements = ['Major_Joinery']
  state.availableMajorImprovements = state.availableMajorImprovements.filter(card => card !== 'Major_Joinery')
})
const toWork = (session: GameSession, round: number): SessionResponse => {
  session.withCtx(() => { for (const actor of session.state.players) markAllWorkersUsed(session.state, actor) })
  let response = session.performRoundEnd()
  for (let step = 0; step < 40 && !(response.state.round === round && response.state.roundPhase === 'work'); step++) {
    if (response.interaction.stateId !== 'wait') response = session.performRoundEnd()
    else {
      const { playerIndex, request } = response.interaction
      response = session.resolveChoice(playerIndex, 'confirm', request.kind === 'feed' ? { selections: [] }
        : request.kind === 'animal-reorg' ? { zones: request.zones } : undefined)
    }
    ok(response)
  }
  expect(response.state).toMatchObject({ round, roundPhase: 'work' })
  return response
}
const invited = (session: GameSession) => {
  const { interaction } = session.getState()
  return interaction.stateId === 'wait' && (interaction.request.options ?? []).some(option => option.sourceCard === id || option.labelKey === 'ui.interactionUseAbility')
}
const placeExtra = (session: GameSession) => {
  chooseSupplyWorkerTurn(session, id)
  return confirmTurns(session, ok(session.resolveChoice(0, 'forest')))
}

it.each([false, true])('gives one extra person in rounds 6 and 8, not in round 7; flag left from an earlier use: %s', flagged => {
  const planned = reserved(flagged)
  toWork(planned, 6)
  const session = restoreSession(planned)
  expect(invited(session)).toBe(true)
  const supply = inactiveWorkersInSupply(session.state.players[0]!).length
  const placed = placeExtra(session)
  expect(placed.state.actionSpaces.find(space => space.id === 'forest')!.takenBy).toMatchObject([{ playerId: placed.state.players[0]!.id }])
  expect(invited(session)).toBe(false)
  const quiet = toWork(session, 7).state.players[0]!
  expect(invited(session)).toBe(false)
  expect(quiet.workers.filter(worker => worker.isActive)).toHaveLength(2)
  expect(inactiveWorkersInSupply(quiet)).toHaveLength(supply)
  expect(plannedRounds(quiet)).toEqual([8, 10])
  toWork(session, 8)
  expect(invited(session)).toBe(true)
  session.dispose()
})

it('keeps its arranged turns when Madonna Statue removes it', () => {
  const session = reserved(false, true)
  const removed = choose(session, playImprovement(session, STATUE), id)
  expect(removed.state.players[0]!).toMatchObject({ minorPlayed: [STATUE], improvements: [] })
  confirmTurns(session, removed)
  for (const round of [6, 7, 8]) {
    toWork(session, round)
    expect(invited(session)).toBe(round !== 7)
    if (round === 7) continue
    placeExtra(session)
    expect(invited(session)).toBe(false)
  }
})
