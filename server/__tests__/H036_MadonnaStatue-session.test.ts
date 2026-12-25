import { expect, it } from 'vitest'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { setCardFlag } from '../../shared/cards/helpers/card-state'
import { mixedSession } from './_helpers/classic-mixed-session'
import { endRound, offers, ok, playMinor, scheduled, settle } from './_helpers/single-card-session'
import { holdWorkerOnCard } from '../../shared/cards/helpers/card-held-workers'
import { reserveSupplyWorker } from '../../shared/domain/supply-workers'
import { inactiveWorkersInSupply, workersAvailable } from '../../shared/domain/player'
import { chooseSupplyWorkerTurn } from './_helpers/supply-worker-turn'
import type { GameState, PlayerState } from '../../shared/contract/types'

const id = 'H036_MadonnaStatue'
const start = (majors: string[], minors: string[], configure: (state: GameState, player: PlayerState) => void = () => {}) => mixedSession(5, (s, p) => {
  p.minorHand = [id]
  p.improvements = majors
  p.minorPlayed = minors
  s.availableMajorImprovements = s.availableMajorImprovements.filter(card => !majors.includes(card))
  configure(s, p)
})

it('removes a major and a minor improvement together with the goods they still owe', () => {
  const session = start(['Major_Well', 'Major_Joinery'], ['G055_Aquavit'], (s, p) => {
    s.futureMeeples = ['Major_Well', 'G055_Aquavit', 'Major_Joinery'].map((cardId, i) => ({ id: `m${i}`, round: 7, playerId: p.id, cardId, resources: { food: 1 } }))
  })
  expect(offers(playMinor(session, id)).map(offer => offer.value)).toEqual(['Major_Well', 'Major_Joinery', 'G055_Aquavit'])
  expect(offers(ok(session.resolveChoice(0, 'Major_Well'))).map(offer => offer.value)).toEqual(['Major_Joinery', 'G055_Aquavit'])
  const r = ok(session.resolveChoice(0, 'G055_Aquavit'))
  const player = r.state.players[0]!
  expect([player.improvements, player.minorPlayed]).toEqual([['Major_Joinery'], [id]])
  expect(r.state.availableMajorImprovements).toContain('Major_Well')
  expect(player.minorHand).not.toContain('G055_Aquavit')
  expect(['Major_Well', 'G055_Aquavit', 'Major_Joinery'].map(card => scheduled(r, card).length)).toEqual([0, 0, 1])
  expect(bonusScore(r, id)).toBe(0)
})

it('asks for a new place for animals kept on a removed card', () => {
  const card = 'C011_WildlifeReserve'
  const session = start(['Major_Joinery'], [card, 'G055_Aquavit'], (_, p) => {
    p.pastures = []
    p.resources.sheep = 1
    p.cardStates[card] = { extraData: { animalCounts: { sheep: 1 } } }
    p.houseAnimals = {}
  })
  playMinor(session, id)
  ok(session.resolveChoice(0, 'Major_Joinery'))
  const r = ok(session.resolveChoice(0, card))
  expect(r.interaction).toMatchObject({ request: { kind: 'animal-reorg' } })
  expect(settle(session, r).state.players[0]!.resources.sheep).toBe(1)
})

it('takes the action space of a removed card out of play', () => {
  const card = 'A039_Chapel'
  const session = start(['Major_Joinery'], [card, 'G055_Aquavit'])
  expect(session.getState().state.actionSpaces.map(space => space.id)).toContain(card)
  playMinor(session, id)
  ok(session.resolveChoice(0, 'Major_Joinery'))
  const r = ok(session.resolveChoice(0, card))
  expect(r.state.actionSpaces.map(space => space.id)).not.toContain(card)
})

it('keeps people from a removed action space away until the Returning Home Phase', () => {
  const card = 'A039_Chapel'
  const session = start(['Major_Joinery'], [card, 'G055_Aquavit'])
  const other = session.state.players[1]!
  const home = workersAvailable(session.state, other)
  session.state.actionSpaces.find(space => space.id === card)!.takenBy = [{ playerId: other.id, workerId: other.workers[0]!.id }]
  expect(workersAvailable(session.state, other)).toBe(home - 1)
  playMinor(session, id)
  ok(session.resolveChoice(0, 'Major_Joinery'))
  const r = ok(session.resolveChoice(0, card))
  expect(workersAvailable(r.state, r.state.players[1]!)).toBe(home - 1)
  const next = endRound(session)
  expect(workersAvailable(next.state, next.state.players[1]!)).toBe(home)
})

it('keeps people held on a removed improvement away until the Returning Home Phase', () => {
  const card = 'F067_GardenersBothy'
  const session = start(['Major_Joinery'], [card, 'G055_Aquavit'], (_, p) => { holdWorkerOnCard(p, card, p.workers[1]!.id) })
  const home = workersAvailable(session.state, session.state.players[0]!)
  playMinor(session, id)
  ok(session.resolveChoice(0, 'Major_Joinery'))
  const r = ok(session.resolveChoice(0, card))
  expect(workersAvailable(r.state, r.state.players[0]!)).toBe(home - 1)
  const next = endRound(session)
  expect(workersAvailable(next.state, next.state.players[0]!)).toBe(home + 1)
})

it('returns a person from the supply that waits on a removed improvement to the supply', () => {
  const card = 'H010_CheerfulAnticipation'
  const session = start(['Major_Joinery'], [card, 'G055_Aquavit'], (_, p) => { reserveSupplyWorker(p, card) })
  const supply = inactiveWorkersInSupply(session.state.players[0]!).length
  playMinor(session, id)
  ok(session.resolveChoice(0, 'Major_Joinery'))
  const player = ok(session.resolveChoice(0, card)).state.players[0]!
  expect(inactiveWorkersInSupply(player)).toHaveLength(supply + 1)
  expect(player.workers.some(worker => worker.supplyUse)).toBe(false)
})

it('leaves a person waiting on an improvement that stays', () => {
  const card = 'H010_CheerfulAnticipation'
  const session = start(['Major_Joinery'], [card, 'G055_Aquavit'], (_, p) => { reserveSupplyWorker(p, card) })
  playMinor(session, id)
  ok(session.resolveChoice(0, 'Major_Joinery'))
  const player = ok(session.resolveChoice(0, 'G055_Aquavit')).state.players[0]!
  expect(player.workers.filter(worker => worker.supplyUse?.sourceCard === card)).toHaveLength(1)
})

it.each([
  ['A022_Telegram', 'triggerRound'],
  ['D022_WorkPermit', 'targetRound'],
])('keeps the turn that %s arranged, because a turn is not a Good', (card, fact) => {
  const session = start(['Major_Joinery'], [card, 'G055_Aquavit'], (_, p) => {
    const worker = card === 'D022_WorkPermit' ? reserveSupplyWorker(p, card) : undefined
    p.cardStates[card] = { extraData: { [fact]: 6, ...(worker ? { reservedWorkerId: worker.id } : {}) } }
  })
  const supply = inactiveWorkersInSupply(session.state.players[0]!).length
  playMinor(session, id)
  ok(session.resolveChoice(0, 'Major_Joinery'))
  const r = ok(session.resolveChoice(0, card))
  expect(r.state.players[0]!.minorPlayed).not.toContain(card)
  expect(inactiveWorkersInSupply(r.state.players[0]!)).toHaveLength(supply)
  const placed: string[] = []
  endRound(session, interaction => {
    if (interaction.sourceCard !== card || placed.length) return
    const offered = chooseSupplyWorkerTurn(session, card)
    placed.push(`${session.state.round}:${offered.interaction.stateId === 'wait' && offered.interaction.promptKey}`)
    return session.resolveChoice(0, 'forest')
  })
  expect(placed).toEqual(['6:ui.interactionPlaceFarmerExtra'])
  expect(session.state.actionSpaces.find(space => space.id === 'forest')!.takenBy).toHaveLength(1)
})

it.each([true, false])('keeps the offer that Toolbox owes for this turn only when something was built: %s', built => {
  const card = 'B027_Toolbox'
  const session = start(['Major_Well'], [card, 'G055_Aquavit'], (_, p) => {
    Object.assign(p.resources, { wood: 5, stone: 5, clay: 5, reed: 5 })
  })
  setCardFlag(session.state.players[0]!, card, built)
  playMinor(session, id)
  ok(session.resolveChoice(0, 'Major_Well'))
  const r = ok(session.resolveChoice(0, card))
  expect(JSON.stringify(r.interaction).includes('Major_Joinery')).toBe(built)
})

it('leaves the food that Fishing Net owes to Fishing', () => {
  const card = 'C051_FishingNet'
  const food = (owed: boolean) => {
    const session = start(['Major_Joinery'], [card, 'G055_Aquavit'], (_, p) => {
      if (owed) p.cardStates[card] = { extraData: { pendingDeposits: 1 } }
    })
    playMinor(session, id)
    ok(session.resolveChoice(0, 'Major_Joinery'))
    ok(session.resolveChoice(0, card))
    return endRound(session).state.actionSpaces.find(space => space.id === 'fishing')!.resources.food ?? 0
  }
  expect(food(true) - food(false)).toBe(2)
})

it.each([
  ['one improvement', ['Major_Joinery'], [], undefined],
  ['a pledged second improvement', ['Major_Joinery', 'Major_Well'], [], 'Major_Well'],
])('cannot be played with %s', (_, majors, minors, pledged) => {
  const session = start(majors, minors, (_s, p) => {
    if (pledged) p.cardStates[pledged] = { pledge: { sourceCardId: 'CWM039_Pawnbroker' } }
  })
  expect(playMinor(session, id).state.players[0]!.minorHand).toContain(id)
})
