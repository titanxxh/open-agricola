import { describe, expect, it, afterEach } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import type { Resource } from '../../shared/contract/types'
import '../../shared/cards/E/E009_BarteringHut'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit26Barter from './_helpers/audit/ae-negative-26-barter'

const CARD_ID = 'E009_BarteringHut'

const FILLER = '__test_placeholder__'

type Animal = 'sheep' | 'boar' | 'cattle'

type BuildingResource = 'wood' | 'clay' | 'reed' | 'stone'

const setup = (resources: Partial<Resource> = {}) => {
  const session = new GameSession(6009, undefined, { playerCount: 2 })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = 14
  state.roundPhase = 'work'
  state.availableMajorImprovements = []
  state.players.forEach((player, index) => {
    setWorkersAtHome(state, player, 2)
    player.minorHand = [FILLER]
    player.occupationHand = [FILLER]
    player.minorPlayed = []
    player.occupationPlayed = []
    player.cardStates = {}
    player.pastures = []
    Object.assign(player.resources, {
      wood: 0, clay: 0, reed: 0, stone: 0, food: index === 0 ? 0 : 20,
      grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
    })
  })
  const owner = state.players[0]!
  owner.minorHand = [CARD_ID]
  Object.assign(owner.resources, resources)
  owner.pastures = [
    { id: 'trade-pasture-1', size: 1, stables: 1, tiles: [{ row: 0, col: 2 }], animalType: null, animalCount: 0 },
    { id: 'trade-pasture-2', size: 1, stables: 1, tiles: [{ row: 1, col: 2 }], animalType: null, animalCount: 0 },
  ]
  owner.stableTiles = [{ row: 0, col: 2 }, { row: 1, col: 2 }]
  state.actionSpaces.forEach((space) => { space.takenBy = [] })
  session.loadState(state)
  return session
}

const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.options ?? []
  : []

const playMinor = (session: GameSession) => {
  let response = session.takeAction(0, 'meeting-place')
  if (response.interaction.stateId !== 'wait') return response
  if (!options(response).some((option) => option.value === CARD_ID)) {
    const improvement = options(response).find((option) =>
      option.value.startsWith('action-improvement-'))
    if (improvement) response = session.resolveChoice(response.interaction.playerIndex, improvement.value)
  }
  if (!response.state.players[0]!.minorHand.includes(CARD_ID)) return response
  if (response.interaction.stateId !== 'wait') return response
  const card = options(response).find((option) => option.value === CARD_ID)
  expect(card).toBeDefined()
  return session.resolveChoice(response.interaction.playerIndex, card!.value)
}

const resolveAnimalReorg = (session: GameSession, response: SessionResponse) => {
  if (response.interaction.stateId !== 'wait'
    || response.interaction.request.kind !== 'animal-reorg') return response
  const player = response.state.players[0]!
  const zones = response.interaction.request.zones.map((zone) => ({ ...zone }))
  for (const animal of ['sheep', 'boar', 'cattle'] as const) {
    const total = player.resources[animal]
    if (total <= 0) continue
    const existing = zones.find((zone) => zone.animalType === animal)
    if (existing) {
      existing.animalCount = total
      continue
    }
    const empty = zones.find((zone) => zone.zoneType === 'pasture' && zone.animalCount === 0)
    expect(empty).toBeDefined()
    empty!.animalType = animal
    empty!.animalCount = total
  }
  return session.resolveChoice(response.interaction.playerIndex, 'confirm', { zones })
}

const takeTrade = (
  session: GameSession,
  initial: SessionResponse,
  animal: Animal,
  preferredPayments: BuildingResource[],
) => {
  let response = initial
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait') return response
  const animalOption = options(response).find((option) =>
    option.effectPreview?.resourcesGained?.[animal] === 1)
  expect(animalOption, JSON.stringify(response.interaction)).toBeDefined()
  response = session.resolveChoice(response.interaction.playerIndex, animalOption!.value)

  let paymentIndex = 0
  let safety = 20
  while (response.interaction.stateId === 'wait' && safety-- > 0) {
    if (response.interaction.request.kind === 'animal-reorg') {
      response = resolveAnimalReorg(session, response)
      continue
    }
    const payOptions = options(response).filter((option) => option.effectPreview?.resourcesPaid)
    if (payOptions.length === 0) break
    const preferred = preferredPayments[paymentIndex++]
    const selected = payOptions.find((option) =>
      preferred && option.effectPreview?.resourcesPaid?.[preferred] === 1) ?? payOptions[0]
    response = session.resolveChoice(response.interaction.playerIndex, selected!.value)
  }
  return response
}

const animalOffers = (response: SessionResponse) => options(response)
  .flatMap((option) => Object.keys(option.effectPreview?.resourcesGained ?? {}))
  .filter((key) => ['sheep', 'boar', 'cattle'].includes(key))

const declineTrade = (session: GameSession, response: SessionResponse) => {
  expect(options(response).some((option) => option.value === '__skip__')).toBe(true)
  return session.resolveChoice(response.interaction.stateId === 'wait'
    ? response.interaction.playerIndex : 0, '__skip__')
}

describe('E009 Bartering Hut parity', () => {
  it('E009 S1: Bartering Hut is free, passes to the next player, and declining once ends it', () => {
    const session = setup({ wood: 2 })
    let response = playMinor(session)

    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[0]!.minorPlayed).not.toContain(CARD_ID)
    response = declineTrade(session, response)

    expect(animalOffers(response)).toEqual([])
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 2, sheep: 0, boar: 0, cattle: 0 })
  })

  it('E009 S2: two mixed building resources buy one sheep', () => {
    const session = setup({ wood: 1, clay: 1 })
    const response = takeTrade(session, playMinor(session), 'sheep', ['wood', 'clay'])
    expect(animalOffers(response)).toEqual([])

    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 0, sheep: 1 })
  })

  it('E009 S3: three building resources buy one pig', () => {
    const session = setup({ wood: 1, clay: 1, reed: 1 })
    const response = takeTrade(session, playMinor(session), 'boar', ['wood', 'clay', 'reed'])
    expect(animalOffers(response)).toEqual([])

    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 0, reed: 0, boar: 1 })
  })

  it('E009 S4: four building resources buy one cattle', () => {
    const session = setup({ wood: 1, clay: 1, reed: 1, stone: 1 })
    const response = takeTrade(
      session, playMinor(session), 'cattle', ['wood', 'clay', 'reed', 'stone'],
    )
    expect(animalOffers(response)).toEqual([])

    expect(response.state.players[0]!.resources)
      .toMatchObject({ wood: 0, clay: 0, reed: 0, stone: 0, cattle: 1 })
  })

  it('E009 S5: Bartering Hut permits exactly two trades', () => {
    const session = setup({ wood: 3, clay: 2 })
    let response = takeTrade(session, playMinor(session), 'sheep', ['wood', 'clay'])
    response = takeTrade(session, response, 'boar', ['wood', 'wood', 'clay'])

    expect(response.state.players[0]!.resources).toMatchObject({ sheep: 1, boar: 1 })
    const anotherAnimalOffer = options(response).some((option) =>
      option.effectPreview?.resourcesGained?.sheep === 1
      || option.effectPreview?.resourcesGained?.boar === 1
      || option.effectPreview?.resourcesGained?.cattle === 1)
    expect(anotherAnimalOffer).toBe(false)
  })

  it('E009 S6: declining the first trade offers no second trade', () => {
    const session = setup({ wood: 4 })
    const response = declineTrade(session, playMinor(session))

    expect(response.ok, response.error).toBe(true)
    expect(animalOffers(response)).toEqual([])
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 4, sheep: 0 })
  })
})

describe('E009 Bartering Hut offers only trades the player can pay', () => {
  it.each([
    [{}, []],
    [{ wood: 1 }, []],
    [{ wood: 2 }, ['sheep']],
    [{ wood: 1, stone: 2 }, ['sheep', 'boar']],
    [{ wood: 2, clay: 1, reed: 1 }, ['sheep', 'boar', 'cattle']],
  ] as const)('E009 S7: with %j the first offer is %j', (resources, offered) => {
    const session = setup(resources)
    const response = playMinor(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
    expect(animalOffers(response)).toEqual(offered)
    if (offered.length === 0) expect(response.state.players[0]!.resources).toMatchObject({ ...resources, sheep: 0 })
  })

  it('E009 S8: after the first trade the second offer reflects what is left', () => {
    const session = setup({ wood: 3, clay: 1 })
    const response = takeTrade(session, playMinor(session), 'sheep', ['wood', 'wood'])

    expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, clay: 1, sheep: 1 })
    expect(animalOffers(response)).toEqual(['sheep'])
  })
})

describe('ae-negative-26-barter', () => {
  const { CARD, sessions, save, ok, finish, make, buy, trade, decline } = audit26Barter
  afterEach(()=>sessions.splice(0).forEach(s=>s.dispose()))
  it('E009 N1 real passing purchase mixed building goods pay exact two three or four for legally housed sheep pig or cattle',()=>{for(const[animal,goods]of[['sheep',['wood','clay']],['boar',['wood','clay','reed']],['cattle',['wood','clay','reed','stone']]]as const){const s=make(Object.fromEntries(goods.map(g=>[g,1]))),a=buy(s),paid=trade(s,a.r,animal,[...goods]),r=finish(s,paid,false);assert.equal(r.state.players[0]!.resources[animal],1);for(const good of goods)assert.equal(r.state.players[0]!.resources[good],0);assert.equal(r.state.players[0]!.resources.food,100);assert.equal(r.state.players[1]!.resources[animal],0);save(`E009-N1-${animal}`,{a,paid,r})}})
  it('E009 N2 two actual trades permit one sheep and one pig then finish without a third trade',()=>{const s=make({wood:3,clay:2}),a=buy(s),first=trade(s,a.r,'sheep',['wood','clay']),second=trade(s,first,'boar',['wood','wood','clay']),r=finish(s,second,false);assert.equal(r.state.players[0]!.resources.sheep,1);assert.equal(r.state.players[0]!.resources.boar,1);assert.equal(r.state.players[0]!.resources.wood,0);assert.equal(r.state.players[0]!.resources.clay,0);assert.ok(!(r.interaction.stateId==='wait'&&r.interaction.request.kind==='choice'));save('E009-N2',{a,first,second,r})})
  it('E009 N3 accepting the first offer and declining the second keeps the rest, and no building resources cannot consume food or grain',()=>{const s=make({wood:4}),a=buy(s),paid=trade(s,a.r,'sheep',['wood','wood']),second=decline(s,paid),r=finish(s,second,false);assert.equal(r.state.players[0]!.resources.sheep,1);assert.equal(r.state.players[0]!.resources.wood,2);save('E009-N3-second',{a,paid,second,r});const empty=make(),b=buy(empty),end=finish(empty,b.r,false);assert.ok(!JSON.stringify(b.r.interaction).includes('resourcesGained'));assert.equal(end.state.players[0]!.resources.food,100);assert.equal(end.state.players[0]!.resources.sheep+end.state.players[0]!.resources.boar+end.state.players[0]!.resources.cattle,0);save('E009-N3-empty',{b,end})})
  it('E009 N4 unknown trade rejects before legal exchange and entire passing purchase undo restores goods animals hand and occupancy',()=>{const s=make({wood:1,clay:1}),before=ok(s.getState()),a=buy(s),error=assertRejectedUnchanged(s,()=>s.resolveChoice(0,'unknown-barter-trade')),paid=trade(s,a.r,'sheep',['wood','clay']),r=finish(s,paid,false),undone=ok(s.undoAction());assert.equal(undone.state.players[0]!.resources.wood,1);assert.equal(undone.state.players[0]!.resources.clay,1);assert.equal(undone.state.players[0]!.resources.sheep,0);assert.ok(undone.state.players[0]!.minorHand.includes(CARD));assert.deepEqual(undone.state.actionSpaces,before.state.actionSpaces);save('E009-N4',{before,a,error,paid,r,undone})})
})
