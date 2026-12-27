import { afterEach, expect, it } from 'vitest'
import { disposeCardSessions, cardSession, offers, ok, playMinor, settle, waiting } from './_helpers/single-card-session'

const POTTER = 'H140_Potter'
afterEach(disposeCardSessions)

it.each(['D060_LargePottery', 'CWM086_GlassblowersShop'])('%s can take a played Potter as the returned Pottery', card => {
  const session = cardSession({ round: 5 }, player => {
    player.occupationPlayed = [POTTER, 'B121_Geologist']
    player.minorHand = [card]
    Object.assign(player.resources, { clay: 1, stone: 1 })
  })
  let response = settle(session, playMinor(session, card))
  if (response.interaction.stateId === 'wait' && offers(response).length === 1) response = settle(session, ok(session.resolveChoice(0, offers(response)[0]!.value)))
  const player = response.state.players[0]!
  expect(player.minorPlayed).toEqual([card])
  expect(player.occupationPlayed).toEqual(['B121_Geologist'])
  expect(player.occupationHand).not.toContain(POTTER)
  expect(response.state.availableMajorImprovements).not.toContain(POTTER)
})

it.each(['D060_LargePottery', 'CWM086_GlassblowersShop'])('%s does not take a Basketmaker', card => {
  const session = cardSession({ round: 5 }, player => {
    player.occupationPlayed = ['H158_Basketmaker']
    player.minorHand = [card]
    Object.assign(player.resources, { clay: 1, stone: 1 })
  })
  const response = settle(session, playMinor(session, card))
  expect(response.state.players[0]!.minorPlayed).toEqual([])
  expect(response.state.players[0]!.occupationPlayed).toEqual(['H158_Basketmaker'])
})

it('Retraining exchanges a played Potter for the Basketmaker’s Workshop', () => {
  const session = cardSession({ round: 5, reveal: ['house-redevelopment'] }, (player, state) => {
    player.occupationPlayed = [POTTER, 'B121_Geologist']
    player.minorPlayed = ['D027_Retraining']
    Object.assign(player.resources, { clay: 2, reed: 1 })
    state.availableMajorImprovements = ['Major_Basket']
  })
  let response = settle(session, ok(session.takeAction(0, 'house-redevelopment')))
  for (let step = 0; step < 5 && waiting(response).request.kind === 'choice'; step += 1) {
    const all = offers(response).map(offer => offer.value)
    const own = waiting(response).sourceCard === 'D027_Retraining' || JSON.stringify(waiting(response).request).includes('D027_Retraining')
    const next = own || !all.includes('__skip__') ? all.find(value => value !== '__skip__')! : '__skip__'
    response = settle(session, ok(session.resolveChoice(0, next)))
  }
  const player = response.state.players[0]!
  expect(player.houseType).toBe('clay')
  expect(player.improvements).toEqual(['Major_Basket'])
  expect(player.occupationPlayed).toEqual(['B121_Geologist'])
  expect(response.state.availableMajorImprovements).toEqual([])
})
