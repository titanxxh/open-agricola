import { afterEach, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { createPlayerActionSpaces } from '../../shared/cards/player-action-space'
import { goodsForState } from '../../shared/cards/helpers/goods'
import { answerHarvest, createIrrigationGame, enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { forkSession } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const game = (configure: (state: GameState, player: PlayerState) => void, options: InitialStateOptions = {}) => {
  const session = createIrrigationGame(configure, options)
  sessions.push(session)
  return session
}
const first = (response: SessionResponse | GameSession): PlayerState => response.state.players[0]!

const choices = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') throw new Error('expected a choice')
  return response.interaction.request.options
}

const pick = (session: GameSession, response: SessionResponse, text: string) => {
  const option = choices(response).find(entry => JSON.stringify(entry).includes(text))
  if (!option) throw new Error(`no option with ${text}`)
  return session.resolveChoice(0, option.value)
}

it.each(irrigationVariants)('C104_Collector takes fruit and cider as different goods: %s', (_name, options) => {
  const session = game((state, player) => {
    player.occupationPlayed = ['C104_Collector']
    state.actionSpaces.push(...createPlayerActionSpaces(state))
  }, options)
  const opened = session.takeAction(0, 'C104_Collector')
  expect(choices(opened).map(({ value }) => value).sort()).toEqual([...goodsForState(session.state)].sort())
  expect(choices(opened)).toHaveLength(options.enableFarmersOfTheMoor ? 14 : 12)
  const done = session.resolveChoice(0, 'wood,clay,reed,stone,fruit,cider')
  expect(done.ok, done.error).toBe(true)
  expect(first(done).resources).toMatchObject({ wood: 1, clay: 1, reed: 1, stone: 1, fruit: 1, cider: 2, begging: 1 })
})

it.each([[1, true], [2, false]])('H100_ChoirBoy counts %i fruit as crops next to 2 wood', (fruit, playable) => {
  const session = game((_state, player) => {
    player.occupationHand = ['H100_ChoirBoy']
    Object.assign(player.resources, { wood: 2, fruit, cider: 5 })
  })
  if (playable) expect(first(playOccupation(session, 'H100_ChoirBoy')).occupationPlayed).toContain('H100_ChoirBoy')
  else {
    const response = session.takeAction(0, 'lessons')
    expect(JSON.stringify(response.interaction)).not.toContain('"value":"H100_ChoirBoy"')
  }
})

it.each([['fruit-seeds', '"fruit":1', 1], ['fruit-seeds', '"cider":1', 0]])('G056_WildFruit pays for a crop from %s with %s: %i food', (space, text, food) => {
  const session = game((_state, player) => {
    player.minorPlayed = ['G056_WildFruit']
    player.cardStates.G056_WildFruit = { counters: { food: 3 } }
  })
  const done = pick(session, session.takeAction(0, space), text)
  expect(done.ok, done.error).toBe(true)
  expect(first(done).resources.food).toBe(20 + food)
})

it('H103_Pieceworker buys another fruit but no cider', () => {
  const buy = (text: string) => {
    const session = game((_state, player) => { player.occupationPlayed = ['H103_Pieceworker'] })
    return { session, response: pick(session, session.takeAction(0, 'fruit-seeds'), text) }
  }
  const fruit = buy('"fruit":1')
  const bought = fruit.session.resolveChoice(0, choices(fruit.response).find(({ value }) => value !== '__skip__')!.value)
  expect(first(bought).resources).toMatchObject({ fruit: 2, food: 19 })
  expect(buy('"cider":1').response.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it.each([[[4], 'food', 17], [[4, 4], 'sheep', 20], [[4, 4, 4], 'boar', 20], [[1], null, 16]] as const)(
  'G167_BargainingHarvester counts the fruit from trees with %o wood: %s, then asks to place an animal before feeding', (levels, reward, food) => {
    const session = game((state, player) => {
      enterHarvestRound(state)
      player.occupationPlayed = ['G167_BargainingHarvester']
      player.fruitTrees = levels.map((wood, row) => ({ row, col: 4, wood }))
    })
    const response = answerHarvest(session)
    expect(first(response).resources).toMatchObject({
      food,
      sheep: Number(reward === 'sheep'),
      boar: Number(reward === 'boar'),
      fruit: levels.filter(wood => wood === 4).length,
    })
  })

it('E134_Omnifarmer stores a harvested fruit', () => {
  const session = game((state, player) => {
    enterHarvestRound(state)
    player.occupationPlayed = ['E134_Omnifarmer']
    player.fruitTrees = [{ row: 0, col: 4, wood: 4 }]
  })
  let response = session.performRoundEnd()
  for (let step = 0; step < 8 && !JSON.stringify(response.interaction).includes('ui.interactionE134Prompt'); step += 1) {
    if (response.interaction.stateId !== 'wait') break
    response = response.interaction.request.kind === 'feed'
      ? session.resolveChoice(response.interaction.playerIndex, 'confirm', { selections: [] })
      : session.resolveChoice(response.interaction.playerIndex, '__skip__')
  }
  const stored = pick(session, response, '"fruit":1')
  expect(first(stored).cardStates.E134_Omnifarmer?.extraData?.storedGoods).toEqual(['fruit'])
  expect(first(stored).resources.fruit).toBe(0)
})

it('D178_SubstituteTeacher gives 1 crop of each type including fruit', () => {
  const session = game((state, player) => {
    player.occupationPlayed = ['D178_SubstituteTeacher']
    state.actionSpaces.push(...createPlayerActionSpaces(state))
    for (const space of state.actionSpaces) if (space.id.startsWith('lessons')) space.takenBy = [{ playerId: state.players[1]!.id, workerId: '1' }]
  }, { playerCount: 5 })
  const done = pick(session, session.takeAction(0, 'D178_SubstituteTeacher'), '"grain":1')
  expect(done.ok, done.error).toBe(true)
  expect(first(done).resources).toMatchObject({ grain: 1, vegetable: 1, fruit: 1, cider: 1 })
})

it('counts fruit, fruit trees and canals as scoring categories of up to 4 points', () => {
  const session = game((_state, player) => {
    player.occupationPlayed = ['D100_LordoftheManor', 'G098_RuleBreaker']
    player.resources.fruit = 7
    player.fruitTrees = [0, 1, 2].map(col => ({ row: 0, col, wood: 1 }))
    player.canals = ['H-1-4', 'H-1-3', 'H-1-2', 'H-2-4', 'H-2-3', 'H-2-2', 'V-1-4']
  })
  const response = session.getState()
  expect(bonusScore(response, 'D100_LordoftheManor')).toBe(1)
  expect(bonusScore(response, 'G098_RuleBreaker')).toBe(2)
})

it('F034_GoldMedal offers the Irrigation categories only with Irrigation', () => {
  const session = game((_state, player) => {
    player.minorHand = ['F034_GoldMedal']
  })
  let response = session.takeAction(0, 'meeting-place')
  if (JSON.stringify(response.interaction).includes('F034_GoldMedal')) response = pick(session, response, 'F034_GoldMedal')
  expect(choices(response).map(({ value }) => value)).toEqual(
    ['grains', 'vegetables', 'sheeps', 'boars', 'cattles', 'fields', 'pastures', 'stables', 'fruits', 'fruitTrees', 'canals'])
  const chosen = session.resolveChoice(0, 'fruits')
  expect(first(chosen).cardStates.F034_GoldMedal?.extraData?.category).toBe('fruits')
})

const tree = (row: number, col: number, wood = 1) => ({ row, col, wood })
const plant = (session: GameSession, tiles: { row: number; col: number }[]) => {
  const response = session.takeAction(0, 'fruit-utilization')
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') pick(session, response, 'plant-fruit-trees')
  return session.commitSelectionChoice(0, { positions: tiles })
}

it('plants no tree on a space that B038_FutureBuildingSite locks', () => {
  const session = game((_state, player) => {
    player.minorPlayed = ['B038_FutureBuildingSite']
    player.cardStates.B038_FutureBuildingSite = { extraData: { locked: [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }] } }
    player.resources.fruit = 1
  })
  const fork = forkSession(session)
  sessions.push(fork)
  expect(plant(session, [{ row: 0, col: 0 }]).ok).toBe(false)
  expect(plant(fork, [{ row: 0, col: 1 }]).ok).toBe(true)
  expect(first(fork).fruitTrees).toEqual([tree(0, 1)])
})

it.each([['H073_Manure', 6], ['G025_Runestone', 10]])('%s plays the field phase for a fruit tree alone', (card, round) => {
  const play = (trees: PlayerState['fruitTrees']) => {
    const session = game((state, player) => {
      enterHarvestRound(state, round)
      player.minorPlayed = [card]
      player.fruitTrees = trees
    })
    const response = session.performRoundEnd()
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId === 'wait') session.resolveChoice(0, choices(response).find(({ value }) => value !== '__skip__')!.value)
    return { offered: session.state.events.some(event => event.type === 'farm.fruitTreesChanged'), fruit: first(session).resources.fruit ?? 0 }
  }
  expect(play([tree(0, 4, 4)])).toMatchObject({ fruit: 1 })
  expect(play([tree(0, 4, 3)])).toEqual({ offered: true, fruit: 0 })
  expect(play([tree(0, 1, 4)])).toEqual({ offered: false, fruit: 0 })
})

it('C072_FestivalPlanning grows a fruit tree although there is no crop', () => {
  const session = game((_state, player) => {
    player.minorHand = ['C072_FestivalPlanning']
    player.occupationPlayed = ['A100_Curator', 'A110_Roughcaster']
    player.fruitTrees = [tree(0, 4, 4)]
  })
  let response = session.takeAction(0, 'meeting-place')
  while (!first(session).minorPlayed.includes('C072_FestivalPlanning')) {
    const option = choices(response).find(({ value }) => value === 'C072_FestivalPlanning') ?? choices(response).find(({ value }) => value !== '__skip__')
    response = session.resolveChoice(0, option!.value)
    expect(response.ok, response.error).toBe(true)
  }
  expect(first(session).resources.fruit).toBe(1)
})

it.each([[true, 2], [false, 0]])('B140_FarmyardWorker counts the wood of a planted tree (planted: %s)', (planted, reward) => {
  const session = game((state, player) => {
    state.round = 10
    player.occupationPlayed = ['B140_FarmyardWorker']
    player.resources.fruit = 1
  })
  const turn = (seat: number, act: () => SessionResponse) => {
    const response = act()
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId === 'wait') expect(session.resolveChoice(seat, 'confirm').ok).toBe(true)
  }
  turn(0, () => planted ? plant(session, [{ row: 0, col: 3 }]) : session.takeAction(0, 'forest'))
  turn(1, () => session.takeAction(1, 'clay-pit'))
  turn(0, () => session.takeAction(0, 'reed-bank'))
  expect(first(session).resources.food).toBe(20)
  turn(1, () => session.takeAction(1, 'fishing'))
  expect(session.state.round).toBe(11)
  expect(first(session).resources.food).toBe(20 + reward)
})
