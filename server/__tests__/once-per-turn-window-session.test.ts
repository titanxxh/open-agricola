import { expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { mixedSession } from './_helpers/classic-mixed-session'
import { choose, restoreSession } from './_helpers/card-play-lifecycle'
import { sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { chooseSupplyWorkerTurn, takeNormalWorkerTurn } from './_helpers/supply-worker-turn'
import { goodsOf, ok } from './_helpers/single-card-session'

const SCHOOL = 'CWM112_VillageSchool'
const MARKET = 'B069_PottersMarket'
const PAY = 'B69-potters-market-anytime'
const HAND = ['A119_FirewoodCollector', 'A131_CraftTeacher', 'A088_HedgeKeeper']

const start = (opponentDone = false) => mixedSession(5, (state, player, opponent) => {
  player.minorPlayed = [SCHOOL, MARKET]
  player.occupationPlayed = []
  player.occupationHand = [...HAND]
  player.minorHand = ['__test_placeholder__']
  Object.assign(player.resources, { clay: 15, food: 20 })
  if (opponentDone) markAllWorkersUsed(state, opponent)
})
const discount = (response: SessionResponse) => sessionOptions(response).find(option => option.sourceCard === SCHOOL)
const payWithSchool = (session: GameSession, card: string) => {
  const before = goodsOf(session.getState()).clay
  const offer = ok(session.takeAnytimeAction(0, PAY))
  const option = discount(offer)
  expect(option, JSON.stringify(offer.interaction)).toBeDefined()
  const paid = choose(session, choose(session, offer, option!.value), `occ:${card}`)
  expect(goodsOf(paid).clay).toBe(before - 2)
  return paid
}
const expectFullPrice = (session: GameSession) => {
  const before = goodsOf(session.getState()).clay
  const paid = ok(session.takeAnytimeAction(0, PAY))
  expect(discount(paid)).toBeUndefined()
  expect(goodsOf(paid).clay).toBe(before - 3)
}

it('counts a use before placing a person as the use of that turn', () => {
  const session = start()
  payWithSchool(session, HAND[0]!)
  expectFullPrice(session)
  ok(session.takeAction(0, 'farmland'))
  expectFullPrice(session)
})

it('still counts it in the closing confirmation of that turn, then refreshes', () => {
  const session = start()
  payWithSchool(session, HAND[0]!)
  const closing = ok(session.takeAction(0, 'day-laborer'))
  expect(closing.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expectFullPrice(session)
  confirmTurns(session, session.getState())
  confirmTurns(session, ok(session.takeAction(1, 'forest')))
  payWithSchool(session, HAND[1]!)
})

it('counts a use during the turn in its closing confirmation', () => {
  const session = start()
  const plowing = ok(session.takeAction(0, 'farmland'))
  payWithSchool(session, HAND[0]!)
  expect(plowing.interaction).toMatchObject({ request: { kind: 'farm-select' } })
  const closing = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }))
  expect(closing.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expectFullPrice(session)
})

it('does not charge a use in the closing confirmation to the next turn', () => {
  const session = start(true)
  ok(session.takeAction(0, 'day-laborer'))
  payWithSchool(session, HAND[0]!)
  const next = confirmTurns(session, session.getState())
  expect(next.state.currentPlayerIndex).toBe(0)
  payWithSchool(session, HAND[1]!)
  ok(session.takeAction(0, 'farmland'))
  expectFullPrice(session)
})

it('keeps the record through save, restore and undo', () => {
  const session = start()
  payWithSchool(session, HAND[0]!)
  const restored = restoreSession(session)
  expectFullPrice(restored)
  ok(restored.takeAction(0, 'farmland'))
  expectFullPrice(restored)
  restored.dispose()
  while (session.state.players[0]!.occupationHand.length < HAND.length || session.getState().interaction.stateId !== 'idle') ok(session.undoStep(0))
  payWithSchool(session, HAND[1]!)
})

it.each(['extra', 'ordinary'])('counts a use while an extra turn is offered as the use of that turn: %s placement', placement => {
  const session = start()
  const player = session.state.players[0]!
  player.minorPlayed.push('A022_Telegram')
  player.cardStates.A022_Telegram = { extraData: { triggerRound: 5 } }
  ok(session.loadState(session.state))
  expect(session.getState().interaction.stateId).toBe('wait')
  payWithSchool(session, HAND[0]!)
  if (placement === 'extra') {
    chooseSupplyWorkerTurn(session, 'A022_Telegram')
    expectFullPrice(session)
    ok(session.resolveChoice(0, 'farmland'))
  } else ok(takeNormalWorkerTurn(session, 'farmland'))
  expect(session.getState().interaction).toMatchObject({ request: { kind: 'farm-select' } })
  expectFullPrice(session)
})
