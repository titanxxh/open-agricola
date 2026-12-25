import { afterEach, expect, it } from 'vitest'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([true, false])('H152 only replacement affordable, build %s', build => {
  const s = cardSession({ round: 10 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = ['H152_GlassMaker']
    Object.assign(player.resources, build ? { wood: 5, reed: 2 } : { clay: 2, reed: 1 })
    revealRoundSpaces(state, 'house-redevelopment')
  })
  let r = ok(s.takeAction(0, build ? 'house-redevelopment' : 'farm-expansion'))
  for (
    let i = 0;
    i < 4 &&
    r.interaction.stateId === 'wait' &&
    r.interaction.request.kind === 'choice' &&
    r.state.players[0]!.houseType === 'wood';
    i++
  )
    r = accept(s, r)
  if (build) r = ok(s.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] }))
  expect(r.state.players[0]!.houseType).toBe(build ? 'wood' : 'clay')
  expect(r.state.players[0]!.rooms).toBe(build ? 3 : 2)
  expect(r.state.players[0]!.resources).toMatchObject({ wood: 0, reed: 0, clay: 0 })
})

it('H152 does not replace a renovation from a minor', () => {
  const s = cardSession({ round: 5 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = ['H152_GlassMaker']
    player.minorHand = ['A013_RenovationCompany']
    Object.assign(player.resources, { wood: 9, reed: 2 })
  })
  const r = accept(s, ok(playMinor(s, 'A013_RenovationCompany')))
  expect(r.state.players[0]!.houseType).toBe('clay')
  expect(r.state.players[0]!.resources.wood).toBe(5)
})

it('H152 both affordable', () => {
  const s = cardSession({ round: 10 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = ['H152_GlassMaker']
    Object.assign(player.resources, { wood: 5, clay: 2, reed: 2 })
    revealRoundSpaces(state, 'house-redevelopment')
  })
  const r = ok(s.takeAction(0, 'house-redevelopment'))
  expect(sessionOptions(r).filter(o => !o.disabled)).toHaveLength(2)
  const original = sessionOptions(r).find(o => o.sourceCard !== 'H152_GlassMaker')!
  expect(ok(s.resolveChoice(0, original.value)).state.players[0]!.houseType).toBe('clay')
})

it('H152 replaces dynamic renovation only once', () => {
  const s = cardSession({ round: 5 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = ['D023_PioneeringSpirit']
    player.occupationPlayed = ['H152_GlassMaker']
    Object.assign(player.resources, { wood: 5, reed: 2 })
  })
  let r = ok(s.takeAction(0, 'D023_PioneeringSpirit'))
  if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice') accept(s, r)
  r = ok(s.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] }))
  expect(r.state.players[0]!.rooms).toBe(3)
})
