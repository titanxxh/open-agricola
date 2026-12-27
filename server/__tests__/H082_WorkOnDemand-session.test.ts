import '../../shared/cards/register-all'
import { afterEach, expect, it } from 'vitest'
import type { SessionResponse } from '../game/authoritative-session'
import { getBoardMarkers } from '../../shared/cards/helpers/card-state'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { restoreSession } from './_helpers/card-play-lifecycle'
import {
  accept, cardSession, disposeCardSessions, endRound, goodsOf, offers, offersCard, pick, playMinor, skip, waiting,
} from './_helpers/single-card-session'
import { goodsFrom, openRound } from './_helpers/whole-round'

const id = 'H082_WorkOnDemand'
afterEach(disposeCardSessions)

const demand = (round: number, configure: (player: PlayerState) => void) => cardSession({ round }, player => {
  player.minorHand = [id]
  configure(player)
})
const placed = (state: GameState) => getBoardMarkers(state.players[0]!, id)
  .map(({ anchor, resources }) => [anchor.kind === 'harvest' ? anchor.round : anchor.kind, resources])
const roundsOffered = (response: SessionResponse) => (waiting(response).request.options ?? [])
  .flatMap(option => typeof option.labelParams?.round === 'number' ? [option.labelParams.round] : [])
const harvest = (round: number, marker: { round: number; resource: string }) => cardSession({ round }, player => {
  player.minorPlayed = [id]
  player.resources.food = 20
  player.cardStates[id] = { extraData: { boardMarkers: [{ anchor: { kind: 'harvest', round: marker.round }, resources: { [marker.resource]: 1 } }] } }
})

it('asks for each remaining harvest and moves one chosen resource per symbol out of the supply', () => {
  const session = demand(8, player => Object.assign(player.resources, { wood: 2, stone: 1 }))
  let response = playMinor(session, id)
  expect(roundsOffered(response)).toEqual([9, 9])
  response = pick(session, response, { paid: { stone: 1 } })
  expect(roundsOffered(response)).toEqual([11])
  response = skip(session, response)
  response = pick(session, response, { paid: { wood: 1 } })
  expect(roundsOffered(response)).toEqual([14])
  response = pick(session, response, { paid: { wood: 1 } })
  expect(placed(response.state)).toEqual([[9, { stone: 1 }], [13, { wood: 1 }], [14, { wood: 1 }]])
  expect(goodsOf(response)).toMatchObject({ wood: 0, stone: 0 })
  expect(offersCard(response, id)).toBe(false)
})

it('includes the harvest of the round in which it is played', () => {
  const session = demand(14, player => { player.resources.clay = 2 })
  const response = pick(session, playMinor(session, id), { paid: { clay: 1 } })
  expect(placed(response.state)).toEqual([[14, { clay: 1 }]])
  expect(goodsOf(response).clay).toBe(1)
})

it('includes the harvest of the round when it is played before the work phase', () => {
  const session = cardSession({ round: 3 }, player => {
    player.houseType = 'stone'
    player.occupationPlayed = ['B097_Scholar']
    player.minorHand = [id]
    player.resources.wood = 1
  })
  let response = openRound(session)
  for (let step = 0; step < 4 && response.state.players[0]!.minorHand.includes(id); step += 1) response = accept(session, response)
  expect(response.state.roundPhase).toBe('preparation')
  expect(roundsOffered(response)).toEqual([4])
  expect(placed(accept(session, response).state)).toEqual([[4, { wood: 1 }]])
})

it('asks nothing without a building resource', () => {
  const session = demand(4, player => { player.resources.food = 5 })
  const response = playMinor(session, id)
  expect(response.state.players[0]!.minorPlayed).toContain(id)
  expect(offersCard(response, id)).toBe(false)
  expect(offers(response)).toEqual([])
  expect(placed(response.state)).toEqual([])
})

it('gives 2 of the placed resource at the start of that harvest and clears the symbol, after a reload', () => {
  const session = restoreSession(harvest(4, { round: 4, resource: 'reed' }))
  const response = endRound(session)
  expect(goodsFrom(response, id)).toEqual([{ reed: 2 }])
  expect(goodsOf(response).reed).toBe(2)
  expect(placed(response.state)).toEqual([])
  session.dispose()
})

it('gives nothing at a harvest without a resource on its symbol', () => {
  const response = endRound(harvest(4, { round: 7, resource: 'reed' }))
  expect(goodsFrom(response, id)).toEqual([])
  expect(placed(response.state)).toEqual([[7, { reed: 1 }]])
})
