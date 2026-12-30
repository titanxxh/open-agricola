import { describe, expect, it, onTestFinished } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import { computeAnimalZones } from '../../shared/domain/animal-zones'
import { collectCardsAs } from '../../shared/cards/helpers/card-type'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import { getUnusedTerrainTiles } from '../../shared/moor/terrain-flow'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { createWorkSession, loadTestCardImpls } from './_helpers/session-fixtures'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { Scoring } from '../../shared/domain'
import { sessionOptions } from './_helpers/card-regression-session'

const setup = (players = 2, round = 12) => {
  const session = createWorkSession({
    options: { playerCount: players, enableFarmersOfTheMoor: true },
    configure: state => {
      state.round = round
      for (const player of state.players) {
        Object.assign(player.resources, { wood: 20, clay: 20, reed: 20, stone: 20, food: 20, fuel: 20 })
        player.farmTerrain = []
      }
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

const take = (session: GameSession, seat: number, ...ids: string[]) => {
  for (const id of ids) {
    expect(session.state.availableMajorImprovements).toContain(id)
    takeMajorImprovementFromSupply(session.state, id)
    session.state.players[seat]!.improvements.push(id)
  }
}

const buyMinor = (session: GameSession, card: string) => {
  session.state.players[0]!.minorHand = [card]
  const menu = session.takeAction(0, 'major-improvement')
  expect(sessionOptions(menu).map(o => o.value)).toContain(card)
  const result = session.resolveChoice(0, card)
  expect(result.ok, result.error).toBe(true)
  return result
}

const rejectMinor = (session: GameSession, card: string) => {
  session.state.players[0]!.minorHand = [card]
  session.loadState(session.state)
  const menu = session.takeAction(0, 'major-improvement')
  expect(menu.ok, menu.error).toBe(true)
  expect(sessionOptions(menu).map(o => o.value)).not.toContain(card)
  const before = JSON.stringify(menu.state)
  const rejected = session.resolveChoice(0, card)
  expect(rejected.ok).toBe(false)
  expect(JSON.stringify(rejected.state)).toBe(before)
  expect(rejected.state.players[0]!.minorHand).toContain(card)
  expect(rejected.state.players[1]!.minorHand).not.toContain(card)
  expect(rejected.state.players[1]!.resources.food).toBe(20)
}

describe('Mandatory results of Moor improvements', () => {
  it.each(['M017_Reforestation', 'M066_LandParcel'])('rejects %s if there is nowhere to plant', card => {
    const session = setup()
    if (card === 'M017_Reforestation') take(session, 0, 'Major_Fireplace1', 'Major_ClayOven', 'Major_Well')
    session.state.players[1]!.minorPlayed = ['M093_FarmhandsQuarters']
    const player = session.state.players[0]!
    player.fields = session.withCtx(() => getUnusedTerrainTiles(player)).map(tile => ({ ...tile, stacks: [] }))
    expect(session.withCtx(() => getUnusedTerrainTiles(player))).toEqual([])
    rejectMinor(session, card)
  })

  it.each(['sold out', 'too expensive'])('does not pass Register of Craftsmen if workshops are %s', reason => {
    const session = setup()
    take(session, 0, 'Major_Fireplace1', 'Major_ClayOven')
    session.state.players[1]!.minorPlayed = ['M093_FarmhandsQuarters']
    if (reason === 'sold out') take(session, 1, 'Major_Joinery', 'Major_Pottery', 'Major_Basket')
    else session.state.players[0]!.resources.stone = 0
    rejectMinor(session, 'M018_RegisterOfCraftsmen')
  })

  it('keeps the Register discount and pays the recipient only after a legal build', () => {
    const session = setup()
    take(session, 0, 'Major_Fireplace1', 'Major_ClayOven')
    session.state.players[1]!.minorPlayed = ['M093_FarmhandsQuarters']
    Object.assign(session.state.players[0]!.resources, { wood: 2, clay: 0, reed: 0, stone: 1 })
    session.loadState(session.state)
    const card = 'M018_RegisterOfCraftsmen'
    const menu = buyMinor(session, card)
    const result = sessionOptions(menu).some(o => o.value === 'Major_Joinery')
      ? session.resolveChoice(0, 'Major_Joinery') : menu
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.improvements).toContain('Major_Joinery')
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 0, stone: 0 })
    expect(result.state.players[1]!.minorHand).toContain(card)
    expect(result.state.players[1]!.resources.food).toBe(21)
  })
})

describe('Moving a covered major to the top', () => {
  it.each([
    ['M062_HearthBrush', 'Major_Moor_TiledOven', 'Major_StoneOven'],
    ['M063_PastoralLetter', 'Major_Moor_VillageChurch', 'Major_Well'],
  ])('%s records its round without a redundant prompt when exposed or gone', (card, target, cover) => {
    for (const bought of [false, true]) {
      const session = setup()
      take(session, 0, 'Major_Fireplace1', 'Major_Fireplace2')
      take(session, 1, cover)
      if (bought) take(session, 1, target)
      session.loadState(session.state)
      const before = structuredClone(session.state.majorImprovementSupply)
      const result = buyMinor(session, card)
      expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
      expect(result.state.majorImprovementSupply).toEqual(before)
      expect(readCardExtraData(result.state.players[0]!, card, 'playedRound')).toBe(12)
    }
  })
})

const upgrades = [
  ['M106_HorseButchery', 'Major_Moor_HorseSlaughterhouse1', 'Major_Fireplace1'],
  ['M068_Church', 'Major_Moor_VillageChurch', 'Major_Well'],
  ['M105_OpenGrill', 'Major_Fireplace1', ''],
  ['M085_OvenInstallation', 'Major_Moor_HeatingOven', 'Major_ClayOven'],
  ['M113_LivingHistoryMuseum', 'Major_Moor_MuseumOfTheMoors', 'Major_Moor_PeatCharcoalKiln'],
] as const

describe('Upgrade identity and supply', () => {
  it('cannot remove a Horse Slaughterhouse that is still in the supply', () => {
    const session = setup()
    take(session, 0, 'Major_Fireplace1', 'Major_Fireplace2')
    rejectMinor(session, 'M106_HorseButchery')
    expect(session.state.availableMajorImprovements).toEqual(expect.arrayContaining([
      'Major_Moor_HorseSlaughterhouse1', 'Major_Moor_HorseSlaughterhouse2',
    ]))
  })

  it.each([1, 2])('removes only Horse Slaughterhouse %i from play when upgraded', copy => {
    const session = setup()
    const paid = 'Major_Moor_HorseSlaughterhouse' + copy
    const other = 'Major_Moor_HorseSlaughterhouse' + (3 - copy)
    take(session, 1, 'Major_Fireplace1', 'Major_Fireplace2')
    take(session, 0, paid)
    session.loadState(session.state)
    const result = buyMinor(session, 'M106_HorseButchery')
    expect(result.state.players[0]!.minorPlayed).toContain('M106_HorseButchery')
    expect(result.state.players[0]!.improvements).toEqual([])
    expect(result.state.availableMajorImprovements).not.toContain(paid)
    expect(result.state.majorImprovementSupply?.flatMap(s => s.cardIds)).not.toContain(paid)
    expect(result.state.availableMajorImprovements).toContain(other)
    session.loadState(result.state)
    expect(session.state.availableMajorImprovements).not.toContain(paid)
  })

  it('keeps the unselected Slaughterhouse in play when the owner has both', () => {
    const session = setup()
    const first = 'Major_Moor_HorseSlaughterhouse1'
    const second = 'Major_Moor_HorseSlaughterhouse2'
    take(session, 1, 'Major_Fireplace1', 'Major_Fireplace2')
    take(session, 0, first, second)
    session.state.players[0]!.minorHand = ['M106_HorseButchery']
    session.loadState(session.state)
    session.takeAction(0, 'major-improvement')
    const payment = session.resolveChoice(0, 'M106_HorseButchery')
    const choice = sessionOptions(payment).find(o => o.labelParams?.cardUsed === second)
    expect(choice).toBeDefined()
    const result = session.resolveChoice(0, choice!.value)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.improvements).toEqual([first])
    expect(result.state.majorImprovementSupply?.flatMap(s => s.cardIds)).not.toContain(second)
  })

  it.each(upgrades)('%s is both types and satisfies Peat Pellets once', card => {
    const session = setup()
    const player = session.state.players[0]!
    player.minorPlayed = [card]
    player.farmTerrain = [{ row: 0, col: 2, kind: 'moor' }]
    session.loadState(session.state)
    const bought = buyMinor(session, 'M020_PeatPellets')
    expect(bought.state.players[0]!.resources.fuel).toBe(21)
    const owner = bought.state.players[0]!
    expect(session.withCtx(() => collectCardsAs(owner, 'major'))).toEqual([card])
    expect(session.withCtx(() => collectCardsAs(owner, 'minor'))).toContain(card)
    expect(owner.improvements).toEqual([])
  })

  it.each(upgrades)('%s preserves the opponent’s Livestock Sustainer slot', (card, source, cover) => {
    const session = setup(5)
    if (cover) take(session, 1, cover)
    take(session, 0, source)
    session.state.players[0]!.occupationPlayed = ['D173_TownClerk']
    if (card === 'M113_LivingHistoryMuseum') session.state.players[0]!.houseType = 'clay'
    const other = session.state.players[1]!
    const sustainer = 'B169_LivestockSustainer'
    other.occupationPlayed = [sustainer]
    other.cardStates[sustainer] = { extraData: { animalCounts: { sheep: 1 }, held: 1, animalType: 'sheep' } }
    other.resources.sheep = 1
    session.loadState(session.state)
    const zone = () => session.withCtx(() => computeAnimalZones(session.state.players[1]!, session.state))
      .find(z => z.cardId === sustainer)
    expect(zone()).toMatchObject({ capacity: 1, animalCount: 1 })
    const result = buyMinor(session, card)
    expect(result.state.players[0]!.minorPlayed).toContain(card)
    expect(result.state.players[0]!.improvements).toEqual([])
    expect(result.state.players[0]!.cardStates.D173_TownClerk?.counters?.food).toBe(1)
    expect(result.state.players[1]!.resources.sheep).toBe(1)
    expect(zone()).toMatchObject({ capacity: 1, animalCount: 1 })
    expect(session.withCtx(() => session.hasPendingAnimalsCheck(session.state.players[1]!))).toBe(false)
  })
})

describe('Craft building identity after the Pottery upgrade', () => {
  const pottery = 'D060_LargePottery'

  it('the Ceramics Stall below the Pottery does not count as a Pottery', () => {
    const session = setup()
    take(session, 1, 'Major_Pottery')
    take(session, 0, 'Major_Moor_CeramicsStall')
    session.loadState(session.state)
    const result = buyMinor(session, 'M028_OutOnTheWallaby')
    expect(result.state.players[0]!.resources.clay).toBe(20)
  })

  it.each(['M028_OutOnTheWallaby', 'M029_Tinker', 'M067_ChamberOfCommerce'])('%s still recognises a Pottery', card => {
    const session = setup()
    const owner = session.state.players[0]!
    owner.minorPlayed = [pottery]
    owner.resources.clay = 2
    if (card === 'M029_Tinker') take(session, 0, 'Major_Fireplace1', 'Major_Well')
    session.loadState(session.state)
    const result = buyMinor(session, card)
    const player = result.state.players[0]!
    if (card === 'M067_ChamberOfCommerce') {
      const score = session.withCtx(() => Scoring.breakdown(result.state, 0))
      const bonus = score.categories.find(c => c.key === 'cardBonusVp')
      expect(bonus?.entries?.find(entry => 'cardId' in entry && entry.cardId === card)?.score).toBe(1)
    } else if (card === 'M028_OutOnTheWallaby') {
      expect(player.resources.clay).toBe(5)
    } else {
      expect(player.resources).toMatchObject({ clay: 3, wood: 21, reed: 21, stone: 21, food: 19 })
    }
  })

  it.each(['work', 'field', 'feeding', 'never'])('Routine Work counts only harvest conversions (Pottery used at %s)', phase => {
    const session = setup(2, 4)
    const card = 'M091_RoutineWork'
    const player = session.state.players[0]!
    player.minorPlayed = [card, pottery]
    const used = phase === 'field' || phase === 'feeding'
    Object.assign(player.resources, { food: 2, clay: 1, grain: 1 })
    if (phase === 'work') {
      Object.assign(player.resources, { food: 0, clay: 2 })
      session.loadState(session.state)
      const menu = session.takeAnytimeAction(0, 'exchange')
      const recipe = sessionOptions(menu).find(option => option.sourceCard === pottery)
      expect(recipe).toBeDefined()
      const paid = session.resolveChoice(0, `bulk:${recipe!.value.split(':')[1]}=1`)
      expect(paid.ok, paid.error).toBe(true)
      expect(paid.state.players[0]!.resources).toMatchObject({ food: 2, clay: 1 })
    } else if (phase === 'field') {
      const grant = 'CUSTOM_FieldPhasePottery'
      loadTestCardImpls(session, { [grant]: { effect: {
        id: grant,
        onHarvestFieldPhase: () => ({
          type: 'leaf', actionId: 'exchange', sourceCard: pottery,
          actionContext: { directTrade: { sourceId: pottery, from: { clay: 1 }, to: { food: 2 } } },
        }),
      } } })
      player.minorPlayed.push(grant)
    }
    for (const owner of session.state.players) markAllWorkersUsed(session.state, owner)
    session.loadState(session.state)
    let result = session.performRoundEnd()
    let rewards = 0
    for (let step = 0; step < 24 && result.state.round === 4; step++) {
      const interaction = result.interaction
      if (interaction.stateId !== 'wait') throw new Error('Expected harvest choice')
      const { request, playerIndex } = interaction
      if (request.kind === 'feed') {
        const recipe = request.exchangeCatalog?.find(item => item.sourceId === pottery)
        const selections = playerIndex === 0 && phase === 'feeding'
          ? [{ sourceId: pottery, exchangeIndex: recipe!.exchangeIndex, count: 1 }] : []
        result = session.resolveChoice(playerIndex, 'confirm', { selections })
      } else if (request.kind === 'heating') {
        result = session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, woodToFuel: 0 })
      } else if (request.kind === 'choice' && interaction.sourceCard === card) {
        rewards++
        const pick = request.options.find(o => o.effectPreview?.kind === 'resourceExchange' && o.effectPreview.resourcesGained?.food === 1)
        expect(pick).toBeDefined()
        result = session.resolveChoice(playerIndex, pick!.value)
      } else {
        result = session.resolveChoice(playerIndex, request.kind === 'choice' ? '__skip__' : 'confirm')
      }
      expect(result.ok, result.error).toBe(true)
    }
    expect(result.state.round).toBe(5)
    expect(result.state.players[0]!.resources.clay).toBe(used ? 0 : 1)
    expect(rewards).toBe(used ? 0 : 1)
  })
})

it('Administration can exchange one food for a single dual-type improvement at the last harvest', () => {
  const session = setup(2, 14)
  const player = session.state.players[0]!
  player.minorPlayed = ['M074_Administration', 'M068_Church']
  Object.assign(player.resources, { food: 3, grain: 1 })
  for (const owner of session.state.players) markAllWorkersUsed(session.state, owner)
  session.loadState(session.state)
  let result = session.performRoundEnd()
  for (let step = 0; step < 8 && result.state.roundPhase !== 'feeding'; step++) {
    expect(sessionOptions(result).map(o => o.value)).toContain('__skip__')
    if (result.interaction.stateId !== 'wait') throw new Error('Expected harvest choice')
    result = session.resolveChoice(result.interaction.playerIndex, '__skip__')
    expect(result.ok, result.error).toBe(true)
  }
  expect(result.state.roundPhase).toBe('feeding')
  expect(result.interaction).toMatchObject({ request: { kind: 'choice' } })
  const options = sessionOptions(result).filter(o => o.value !== '__skip__')
  expect(options).toHaveLength(1)
  const paid = session.resolveChoice(0, options[0]!.value)
  expect(paid.ok, paid.error).toBe(true)
  expect(paid.interaction).toMatchObject({ request: { kind: 'feed', foodUsed: 2 } })
})
