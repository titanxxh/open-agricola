import { describe, expect, it, onTestFinished } from 'vitest'
import type { AnimalKey } from '../../shared/contract/animals'
import type { PlayerState } from '../../shared/contract/types'
import type { SessionResponse } from '../game/authoritative-session'
import { playMinor } from './_helpers/card-regression-session'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { confirmTurns } from './_helpers/classic-fl'
import { setupMoorAudit } from './_helpers/moor-rules-audit'

const lamp = 'CWM094_LampOil'
const zoo = 'CWM098_PettingZoo'
const ram = 'CWM102_Ram'
const brabant = 'CFL005_Brabant'
const reeve = 'A135_AnimalReeve'
const loom = 'B039_Loom'
const fodder = 'D035_FodderChamber'
const prize = 'M073_StockBreedingPrize'
const shepherd = 'CFL003_BelgianShepherd'
const sustainer = 'B169_LivestockSustainer'

const bonus = (r: SessionResponse, cardId: string) =>
  r.scores![0]!.categories.flatMap(c => c.entries)
    .filter(e => e.type === 'bonus' && e.cardId === cardId)
    .reduce((total, e) => total + e.score, 0)

const stock = (player: PlayerState, animals: Partial<Record<AnimalKey, number>>) => {
  const edges = new Set<string>()
  for (const [type, count] of Object.entries(animals)) {
    const col = player.pastures.length + 1
    player.pastures.push({
      id: 'pasture-' + col, tiles: [{ row: 0, col }],
      animalType: type as AnimalKey, animalCount: count,
    })
    player.resources[type as AnimalKey] = count
    for (const edge of ['H-0-' + col, 'H-1-' + col, 'V-0-' + col, 'V-0-' + (col + 1)]) edges.add(edge)
  }
  player.fenceSegments = [...edges].map(edge => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } }))
}

describe('animals on the farmyard and animals held on a card', () => {
  it.each([shepherd, 'CWM013_Cowboy', sustainer])('counts only farmyard sheep from %s for Lamp Oil and Petting Zoo', source => {
    const session = mixedSession(10, (state, player, opponent) => {
      if (source === shepherd) player.minorPlayed = [source]
      else player.occupationPlayed = [source]
      if (source === sustainer) opponent.improvements = ['Major_Well', 'Major_Joinery']
      player.minorHand = [lamp]
      Object.assign(player.resources, { wood: 2, clay: 2 })
      revealSpace(state, 'sheep-market')
      state.actionSpaces.find(a => a.id === 'sheep-market')!.resources.sheep = 2
    })
    const response = session.takeAction(0, 'sheep-market')
    const interaction = response.interaction
    if (interaction.stateId !== 'wait' || interaction.request.kind !== 'animal-reorg') throw Error('expected animal placement')
    const zone = interaction.request.zones.find(z => z.cardId === source)
    expect(zone?.capacity).toBe(2)
    const placed = confirmTurns(session, session.resolveChoice(0, 'confirm', {
      zones: [{ ...zone, animalType: 'sheep', animalCount: 2, animalCounts: { sheep: 2 } }],
    }))
    expect(placed.state.players[0]!.resources.sheep).toBe(2)
    confirmTurns(session, session.takeAction(1, 'forest'))
    const bought = playMinor(session, lamp)
    expect(bought.state.players[0]!.minorPlayed.includes(lamp)).toBe(source !== sustainer)
    const scoring = mixedSession(14, (_state, player, opponent) => {
      player.resources.sheep = 2
      player.minorPlayed = [zoo, ...placed.state.players[0]!.minorPlayed]
      player.occupationPlayed = [...placed.state.players[0]!.occupationPlayed]
      player.cardStates = structuredClone(placed.state.players[0]!.cardStates)
      opponent.improvements = [...placed.state.players[1]!.improvements]
      stock(player, { boar: 1, cattle: 1 })
    })
    expect(bonus(scoring.getState(), zoo)).toBe(source === sustainer ? 0 : 1)
  })
})

describe('Ram is a sheep when scoring', () => {
  it.each([true, false])('counts a Ram as a farmyard sheep for Petting Zoo, ram=%s', hasRam => {
    const scoring = mixedSession(14, (_state, player) => {
      stock(player, { sheep: 1, boar: 1, cattle: 1 })
      player.minorPlayed = hasRam ? [zoo, ram] : [zoo]
    }).getState()
    expect(scoring.state.players[0]!.resources.sheep).toBe(1)
    expect(bonus(scoring, zoo)).toBe(hasRam ? 1 : 0)
  })

  it.each([true, false])('counts toward Loom and Fodder Chamber without creating an animal, ram=%s', hasRam => {
    const r = mixedSession(14, (_state, player) => {
      stock(player, { sheep: 2, cattle: 2 })
      player.minorPlayed = [loom, fodder, ...(hasRam ? [ram] : [])]
    }).getState()
    expect(r.state.players[0]!.resources.sheep).toBe(2)
    expect(r.scores![0]!.categories.find(c => c.key === 'sheeps')!.quantity).toBe(hasRam ? 3 : 2)
    expect([bonus(r, loom), bonus(r, fodder)]).toEqual(hasRam ? [1, 1] : [0, 0])
  })

  it.each([true, false])('includes a scoring sheep for Animal Reeve and Brabant, ram=%s', hasRam => {
    const reeveResult = mixedSession(14, (_state, player, opponent) => {
      stock(player, { sheep: 1, boar: 2, cattle: 2 })
      opponent.occupationPlayed = [reeve]
      player.minorPlayed = hasRam ? [ram] : []
    }).getState()
    expect(bonus(reeveResult, reeve)).toBe(hasRam ? 1 : 0)
    const brabantResult = mixedSession(14, (_state, player) => {
      stock(player, { boar: 1 })
      player.minorPlayed = hasRam ? [brabant, ram] : [brabant]
    }).getState()
    expect(bonus(brabantResult, brabant)).toBe(hasRam ? 0 : 5)
  })

  it.each([true, false])('completes a four-species Stock Breeding Prize set, ram=%s', hasRam => {
    const session = setupMoorAudit(2, 14)
    onTestFinished(() => session.dispose())
    const player = session.state.players[0]!
    stock(player, { boar: 1, cattle: 1, horse: 1 })
    player.minorPlayed = hasRam ? [prize, ram] : [prize]
    session.loadState(session.state)
    expect(bonus(session.getState(), prize)).toBe(hasRam ? 1 : 0)
  })
})

describe('Brabant uses the animal categories in the current game', () => {
  it.each([
    { animals: { sheep: 1, boar: 1 }, card: false, expected: 5 },
    { animals: {}, card: false, expected: 0 },
    { animals: { horse: 1, boar: 1 }, card: true, expected: 0 },
    { animals: { horse: 1 }, card: true, expected: 5 },
  ])('counts missing Moor animals with $animals and Ram=$card', ({ animals, card, expected }) => {
    const session = setupMoorAudit(2, 14)
    onTestFinished(() => session.dispose())
    const owner = session.state.players[0]!
    stock(owner, animals)
    owner.minorPlayed = card ? [brabant, ram] : [brabant]
    session.loadState(session.state)
    const scored = session.getState()
    expect(bonus(scored, brabant)).toBe(expected)
    expect(scored.scores[0]!.categories.find(category => category.key === 'horses')?.total)
      .toBe('horse' in animals ? 1 : -1)
  })

  it('still awards five points for missing all three animals in a regular game', () => {
    const session = mixedSession(14, (_state, player) => { player.minorPlayed = [brabant] })
    expect(bonus(session.getState(), brabant)).toBe(5)
  })
})
