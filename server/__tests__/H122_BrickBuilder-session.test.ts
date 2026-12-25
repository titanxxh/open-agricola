import { afterEach, expect, it } from 'vitest'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { playMinor } from './_helpers/card-regression-session'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([0, 1])('H122 renovation, %i real stone needed', stone => {
  const s = cardSession({ round: 10 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = ['H122_BrickBuilder']
    player.houseType = 'clay'
    Object.assign(player.resources, { stone, clay: 2, reed: 1 })
    revealRoundSpaces(state, 'house-redevelopment')
  })
  const r = s.takeAction(0, 'house-redevelopment')
  expect(r.ok, r.error).toBe(stone === 1)
  expect(r.state.players[0]!.houseType).toBe(stone ? 'stone' : 'clay')
  expect(r.state.players[0]!.resources.clay).toBe(2 - stone)
})

it('H122 naked payment for Stone Axe', () => {
  const s = cardSession({ round: 5 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = ['H122_BrickBuilder']
    player.minorPlayed = ['E075_StoneAxe']
    player.resources.clay = 1
    state.actionSpaces.find(a => a.id === 'forest')!.resources.wood = 3
  })
  let r = ok(s.takeAction(0, 'forest'))
  for (let n = 0; n < 4 && r.state.players[0]!.resources.clay && r.interaction.stateId === 'wait'; n++) r = accept(s, r)
  expect(r.state.players[0]!.resources).toMatchObject({ wood: 6, clay: 0, stone: 0 })
})

it('H122 improvement, single stone', () => {
  const s = cardSession({ round: 5 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = ['H122_BrickBuilder']
    player.minorHand = ['H033_FrontGarden']
    player.resources.clay = 1
  })
  const r = ok(playMinor(s, 'H033_FrontGarden'))
  expect(r.state.players[0]!.minorPlayed).toContain('H033_FrontGarden')
  expect(r.state.players[0]!.resources.clay).toBe(0)
})

it.each([true, false])('H122 fixed-price C169 renovation, substitute %s', present => {
  const s = cardSession({ round: 10 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = present ? ['C169_FastMason', 'H122_BrickBuilder'] : ['C169_FastMason']
    player.houseType = 'clay'
    Object.assign(player.resources, { stone: 0, clay: 1, reed: 0 })
    revealRoundSpaces(state, 'western-quarry')
    state.actionSpaces.find(x => x.id === 'western-quarry')!.resources.stone = 1
  })
  let r = ok(s.takeAction(0, 'western-quarry'))
  if (present) r = accept(s, r)
  expect(r.state.players[0]!.houseType).toBe(present ? 'stone' : 'clay')
  expect(r.state.players[0]!.resources).toMatchObject({ stone: present ? 0 : 1, clay: present ? 0 : 1, reed: 0 })
})

it('H122 receives two clay after baking bread', () => {
  const session = cardSession({ round: 5 }, player => {
    player.occupationPlayed = ['H122_BrickBuilder']
    player.improvements = ['Major_Fireplace1']
    player.resources.grain = 1
  })
  let response = ok(session.takeAction(0, 'grain-utilization'))
  if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice')
    response = accept(session, response)
  expect(response.state.players[0]!.resources).toMatchObject({ grain: 0, clay: 2, food: 2 })
})
