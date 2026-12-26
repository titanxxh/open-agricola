import { afterEach, expect, it } from 'vitest'
import { bonusPointsOn, cardSession, disposeCardSessions, goodsOf, nextTurn, ok, offers, pick, playMinor, settle, use } from './_helpers/single-card-session'
import { restoreSession } from './_helpers/card-play-lifecycle'

const id = 'H039_Tavern'
afterEach(disposeCardSessions)

const played = () => cardSession({}, player => { player.minorPlayed = [id] })

it('opens for the other player on the turn after it is played and pays them 3 food', () => {
  const session = cardSession({}, player => {
    player.minorHand = [id]
    Object.assign(player.resources, { wood: 2, stone: 1 })
  })
  const bought = settle(session, playMinor(session, id))
  expect(goodsOf(bought)).toMatchObject({ wood: 0, stone: 0 })
  expect(bought.state.actionSpaces.filter(space => space.id === id)).toHaveLength(1)
  const used = nextTurn(session, bought, id)
  expect(goodsOf(used, 1).food).toBe(3)
  expect(bonusPointsOn(used, id, 1)).toBe(0)
  expect(used.state.actionSpaces.find(space => space.id === id)!.takenBy).toHaveLength(1)
})

it('lets the owner choose 3 food', () => {
  const session = played()
  const response = pick(session, use(session, id), { gained: { food: 3 } })
  expect(goodsOf(response).food).toBe(3)
  expect(bonusPointsOn(response, id)).toBe(0)
})

it('lets the owner choose 2 points, also after a restore', () => {
  const session = restoreSession(played())
  const menu = use(session, id)
  expect(offers(menu)).toHaveLength(2)
  const response = ok(session.resolveChoice(0, offers(menu).find(offer => !offer.gained?.food)!.value))
  expect(goodsOf(response).food).toBe(0)
  expect(bonusPointsOn(response, id)).toBe(2)
  session.dispose()
})

it('gives another player no choice and is used once per round', () => {
  const session = played()
  const response = nextTurn(session, use(session, 'forest'), id)
  expect(offers(response)).toEqual([])
  expect(goodsOf(response, 1).food).toBe(3)
  expect(bonusPointsOn(response, id, 0) + bonusPointsOn(response, id, 1)).toBe(0)
  ok(session.resolveChoice(0, 'confirm'))
  expect(session.takeAction(0, id).ok).toBe(false)
})
