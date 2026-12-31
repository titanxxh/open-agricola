import { isDeepStrictEqual } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { FarmTilePosition, FruitTree, GameState, InteractionSelection, PlayerState, Resource, ScoreCategoryKey } from '../../shared/contract/types'
import { getFarmyardTilePositions, positionKey } from '../../shared/domain/farm'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { eventsToLogEntries } from '../../shared/events/log-mapper'
import { computeScores } from '../../shared/domain/scoring'
import { answerHarvest, createIrrigationGame, enterHarvestRound, irrigationVariants, moorOptions, riverTile } from './_helpers/irrigation-fixtures'
import { createWorkSession, forkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const game = (configure: (state: GameState, player: PlayerState) => void, options: InitialStateOptions = {}) => {
  const session = createIrrigationGame(configure, options)
  sessions.push(session)
  return session
}

const tree = (row: number, col: number, wood = 1) => ({ row, col, wood })
const first = (session: GameSession): PlayerState => session.state.players[0]!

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

const tileSelection = (response: SessionResponse): Extract<InteractionSelection, { kind: 'farm-position' }> => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'selection'
    || response.interaction.request.selection.kind !== 'farm-position') throw new Error('expected a farm selection')
  return response.interaction.request.selection
}

const keys = (tiles: readonly FarmTilePosition[]) => tiles.map(({ row, col }) => `${row}-${col}`).sort()
const anytimeIds = (response: SessionResponse) => response.interaction.anytimeActions.map(({ id }) => id)
const lockedSpaces = [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }]
const onlyLockedSpacesLeft = (player: PlayerState, trees: FruitTree[] = []) => {
  player.minorPlayed = ['B038_FutureBuildingSite']
  player.cardStates.B038_FutureBuildingSite = { extraData: { locked: lockedSpaces } }
  player.fruitTrees = trees
  const used = [...lockedSpaces, ...player.roomTiles, ...trees].map(positionKey)
  player.fields = getFarmyardTilePositions(player).filter(tile => !used.includes(positionKey(tile))).map(tile => ({ ...tile, stacks: [] }))
}
const blockedPlanting = {
  ok: true,
  interaction: {
    request: { kind: 'engine-blocked', actionId: 'plant-fruit-trees' },
    promptKey: 'ui.interactionEngineBlocked',
    allowedCommands: ['undoStep', 'undoAction'],
  },
}
const details = (session: GameSession) => eventsToLogEntries(session.state.events, { playerNames: {} })
  .flatMap(entry => entry.key === 'log.actionDetail' ? [(entry.params as { detailParts: unknown }).detailParts] : [])

describe.each(irrigationVariants)('fruit, trees and cider: %s', (_name, options) => {
  it('starts every player with 1 cider and no fruit', () => {
    const session = game(() => {}, options)
    for (const player of session.state.players) {
      expect(player.resources).toMatchObject({ fruit: 0, cider: 1 })
      expect(player.fruitTrees).toEqual([])
    }
    expect(session.state.actionSpaces.map(({ id }) => id)).toEqual(expect.arrayContaining(['fruit-seeds', 'irrigation', 'fruit-utilization']))
  })

  it('gives 1 fruit or 1 cider on Fruit Seeds', () => {
    const session = game(() => {}, options)
    const fork = forkSession(session)
    sessions.push(fork)
    expect(pick(session, session.takeAction(0, 'fruit-seeds'), '"fruit":1').ok).toBe(true)
    expect(first(session).resources).toMatchObject({ fruit: 1, cider: 1 })
    expect(pick(fork, fork.takeAction(0, 'fruit-seeds'), '"cider":1').ok).toBe(true)
    expect(first(fork).resources).toMatchObject({ fruit: 0, cider: 2 })
  })

  it('plants connected trees for 1 fruit each', () => {
    const session = game((_state, player) => { player.resources.fruit = 3 }, options)
    const request = tileSelection(session.takeAction(0, 'fruit-utilization'))
    expect(request).toMatchObject({ minSelections: 1, maxSelections: 3, connectedTo: [] })
    expect(request.selectablePositions).toHaveLength(13)
    expect(session.commitSelectionChoice(0, { positions: [tree(0, 4), tree(2, 4)] })).toMatchObject({ ok: false })
    expect(first(session).fruitTrees).toEqual([])
    const planted = session.commitSelectionChoice(0, { positions: [tree(0, 4), tree(1, 4)] })
    expect(planted.ok, planted.error).toBe(true)
    expect(first(session).fruitTrees).toEqual([tree(0, 4), tree(1, 4)])
    expect(first(session).resources).toMatchObject({ fruit: 1, wood: 0 })
    expect(details(session)).toContainEqual(expect.objectContaining({ costs: { fruit: 2 }, effects: { plantFruitTrees: 2 } }))
    const restored = forkSession(session)
    sessions.push(restored)
    expect(first(restored).fruitTrees).toEqual(first(session).fruitTrees)
    expect(session.undoAction().ok).toBe(true)
    expect(first(session).fruitTrees).toEqual([])
    expect(first(session).resources.fruit).toBe(3)
  })

  it('plants next to the trees on the farm and never on a used space', () => {
    const session = game((_state, player) => {
      player.resources.fruit = 2
      player.fruitTrees = [tree(0, 2)]
      player.fields = [{ row: 0, col: 1, stacks: [] }]
    }, options)
    const request = tileSelection(session.takeAction(0, 'fruit-utilization'))
    expect(request.connectedTo).toEqual([{ row: 0, col: 2 }])
    expect(keys(request.selectablePositions)).toEqual(['0-3', '0-4', '1-1', '1-2', '1-3', '2-2'])
    expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }] })).toMatchObject({ ok: false })
    expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }, { row: 0, col: 3 }] })).toMatchObject({ ok: true })
    expect(first(session).fruitTrees).toEqual([tree(0, 2), tree(0, 4), tree(0, 3)])
  })

  it('plants on after a tree on the last other space releases B038_FutureBuildingSite', () => {
    const start = (fruit: number) => {
      const session = game((_state, player) => {
        onlyLockedSpacesLeft(player)
        player.fields = player.fields.filter(({ row, col }) => row !== 0 || col !== 1)
        player.resources.fruit = fruit
      }, options)
      const request = tileSelection(session.takeAction(0, 'fruit-utilization'))
      expect(keys(request.selectablePositions)).toEqual(['0-1'])
      return { session, planted: session.commitSelectionChoice(0, { positions: [{ row: 0, col: 1 }] }) }
    }
    const { session, planted } = start(3)
    const more = tileSelection(pick(session, planted, 'plant-fruit-trees'))
    expect(more.maxSelections).toBe(2)
    expect(keys(more.selectablePositions)).toEqual(keys(lockedSpaces))
    expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 0 }] })).toMatchObject({
      ok: true, interaction: { request: { kind: 'confirm-next-player' } },
    })
    expect(first(session).fruitTrees).toEqual([tree(0, 1), tree(0, 0)])
    expect(first(session).resources.fruit).toBe(1)
    expect(details(session).filter(parts => JSON.stringify(parts).includes('plantFruitTrees'))).toEqual([
      expect.objectContaining({ costs: { fruit: 1 }, effects: { plantFruitTrees: 1 } }),
      expect.objectContaining({ costs: { fruit: 1 }, effects: { plantFruitTrees: 1 } }),
    ])

    expect(start(1).planted).toMatchObject({ ok: true, interaction: { request: { kind: 'confirm-next-player' } } })
  })

  it('asks for an undo when a cut tree leaves no space for an accepted planting', () => {
    const session = game((_state, player) => {
      onlyLockedSpacesLeft(player, [tree(0, 2), tree(0, 4)])
      player.fields = player.fields.filter(({ row, col }) => row !== 0 || col !== 1)
      player.resources.fruit = 2
    }, options)
    session.takeAction(0, 'fruit-utilization')
    const planted = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 1 }] })
    expect(keys(tileSelection(pick(session, planted, 'plant-fruit-trees')).selectablePositions)).toEqual(['0-0', '1-1'])
    session.takeAnytimeAction(0, 'cut-fruit-trees')
    expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }] })).toMatchObject(blockedPlanting)

    const restored = forkSession(session)
    sessions.push(restored)
    expect(restored.getState()).toMatchObject(blockedPlanting)
    expect(restored.undoStep(0).ok).toBe(true)
    expect(keys(tileSelection(restored.undoStep(0)).selectablePositions)).toEqual(['0-0', '1-1'])
    expect(restored.commitSelectionChoice(0, { positions: [{ row: 0, col: 0 }] })).toMatchObject({ ok: true })
    expect(first(restored).fruitTrees).toEqual([tree(0, 2), tree(0, 4), tree(0, 1), tree(0, 0)])
  })

  it('asks for an undo when the fruit for an open planting is spent', () => {
    const session = game((_state, player) => { player.resources.fruit = 1 }, options)
    tileSelection(session.takeAction(0, 'fruit-utilization'))
    expect(pick(session, session.takeAnytimeAction(0, 'exchange'), '"fruit":1')).toMatchObject(blockedPlanting)
    expect(session.undoAction(0)).toMatchObject({ ok: true, interaction: { stateId: 'idle' } })
    expect(first(session).resources.fruit).toBe(1)
  })

  it('keeps an open planting choice when a saved game is restored', () => {
    const session = game((_state, player) => { player.resources.fruit = 1 }, options)
    tileSelection(session.takeAction(0, 'fruit-utilization'))
    const restored = forkSession(session)
    sessions.push(restored)
    expect(tileSelection(restored.getState()).maxSelections).toBe(1)
    expect(restored.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }] })).toMatchObject({ ok: true })
    expect(first(restored).fruitTrees).toEqual([tree(0, 3)])
  })

  it('does not plow a space with a fruit tree', () => {
    const session = game((_state, player) => { player.fruitTrees = [tree(0, 3)] }, options)
    const response = session.takeAction(0, 'farmland')
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select'
      || response.interaction.request.farm.farmType !== 'plow') throw new Error('expected a plow selection')
    expect(keys(response.interaction.request.farm.selectableTiles)).not.toContain('0-3')
  })

  it('presses any number of fruit only with a cooking improvement', () => {
    const plain = game((_state, player) => { player.resources.fruit = 2 }, options)
    tileSelection(plain.takeAction(0, 'fruit-utilization'))

    const session = game((_state, player) => {
      player.resources.fruit = 2
      player.improvements.push('Major_Fireplace1')
    }, options)
    const opened = pick(session, session.takeAction(0, 'fruit-utilization'), 'press-fruit')
    expect(choices(opened)).toHaveLength(2)
    const pressed = pick(session, opened, '"cider":2')
    expect(pressed.ok, pressed.error).toBe(true)
    expect(first(session).resources).toMatchObject({ fruit: 0, cider: 3 })
  })

  it('cannot use Fruit Utilization without fruit', () => {
    const session = game((_state, player) => { player.improvements.push('Major_Fireplace1') }, options)
    expect(session.takeAction(0, 'fruit-utilization').ok).toBe(false)
  })

  it('grows trees by their water and yields 1 fruit past level 4', () => {
    const session = game((state, player) => {
      enterHarvestRound(state)
      player.fruitTrees = [tree(0, 1), tree(0, 4), tree(1, 4, 3), tree(2, 4, 4)]
      player.canals = ['V-1-4', 'H-2-4']
    }, options)
    answerHarvest(session)
    expect(first(session).fruitTrees).toEqual([tree(0, 1), tree(0, 4, 2), tree(1, 4, 4), tree(2, 4, 4)])
    expect(first(session).resources).toMatchObject({ fruit: 2, wood: 0 })
    expect(session.state.events).toContainEqual(expect.objectContaining({
      type: 'farm.fruitTreesChanged', change: 'grow', levels: 2, trees: [tree(0, 4, 2), tree(1, 4, 4)],
    }))
    expect(session.state.events).toContainEqual(expect.objectContaining({
      type: 'resource.moved', reason: 'reap', resources: { fruit: 2 }, from: { kind: 'supply' },
    }))
  })

  it('cuts whole trees at any time and leaves the others standing', () => {
    const session = game((_state, player) => { player.fruitTrees = [tree(0, 2, 2), tree(0, 3, 4), tree(0, 4)] }, options)
    expect(anytimeIds(session.getState())).toContain('cut-fruit-trees')
    const request = tileSelection(session.takeAnytimeAction(0, 'cut-fruit-trees'))
    expect(request.connectedTo).toBeUndefined()
    expect(keys(request.selectablePositions)).toEqual(['0-2', '0-3', '0-4'])
    expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }] })).toMatchObject({ ok: true })
    expect(first(session).fruitTrees).toEqual([tree(0, 2, 2), tree(0, 4)])
    expect(first(session).resources.wood).toBe(4)
    expect(session.undoStep().ok).toBe(true)
    expect(first(session).fruitTrees).toHaveLength(3)
    expect(first(session).resources.wood).toBe(0)
  })

  it('counts the wood of a cut tree as obtained for A048_ShavingHorse', () => {
    const cut = (wood: number) => {
      const session = game((_state, player) => {
        player.minorPlayed = ['A048_ShavingHorse']
        player.resources.wood = wood
        player.fruitTrees = [tree(0, 2, 3), tree(0, 3)]
      }, options)
      session.takeAnytimeAction(0, 'cut-fruit-trees')
      const response = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] })
      expect(response.ok, response.error).toBe(true)
      return { session, response }
    }
    const few = cut(1)
    expect(few.response.interaction.stateId).toBe('idle')
    expect(first(few.session).resources).toMatchObject({ wood: 4, food: 20 })

    const offered = cut(2)
    expect(choices(offered.response).length).toBeGreaterThan(0)
    const restored = forkSession(offered.session)
    sessions.push(restored)
    expect(restored.resolveChoice(0, '__skip__').ok).toBe(true)
    expect(first(restored).resources).toMatchObject({ wood: 5, food: 20 })

    const { session } = cut(4)
    expect(first(session).resources).toMatchObject({ wood: 6, food: 23 })
    expect(first(session).fruitTrees).toEqual([tree(0, 3)])
    expect(session.state.events.filter(event => event.type === 'resource.moved' && event.from.kind === 'field')).toEqual([
      expect.objectContaining({ resources: { wood: 3 }, sourceActionId: 'cut-fruit-trees', from: { kind: 'field', playerId: first(session).id, row: 0, col: 2 } }),
    ])
    expect(details(session)).toContainEqual(expect.objectContaining({ gains: { wood: 3 } }))
    expect(session.undoStep().ok).toBe(true)
    expect(first(session).resources).toMatchObject({ wood: 4, food: 20 })
    expect(first(session).fruitTrees).toHaveLength(2)
  })

  it('cuts a tree while another action waits for wood', () => {
    const session = game((_state, player) => {
      player.resources.wood = 1
      player.fruitTrees = [tree(0, 2, 2)]
    }, options)
    session.takeAction(0, 'irrigation')
    tileSelection(session.takeAnytimeAction(0, 'cut-fruit-trees'))
    const back = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] })
    expect(back.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'canal', maxSelections: 3 } } })
  })

  it('opens the space of a cut tree to the action in progress', () => {
    const session = game((_state, player) => {
      player.resources.wood = 2
      player.fruitTrees = [tree(0, 3, 2)]
    }, options)
    const stables = (response: SessionResponse) => {
      if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select'
        || response.interaction.request.farm.farmType !== 'stable') throw new Error('expected a stable selection')
      return response.interaction.request.farm
    }
    const before = stables(session.takeAction(0, 'farm-expansion'))
    expect(before.maxSelections).toBe(1)
    expect(keys(before.selectableTiles)).not.toContain('0-3')
    session.takeAnytimeAction(0, 'cut-fruit-trees')
    const after = stables(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }] }))
    expect(after.maxSelections).toBe(2)
    expect(keys(after.selectableTiles)).toContain('0-3')
    expect(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 3 }, { row: 0, col: 4 }] })).toMatchObject({ ok: true })
    expect(first(session).resources.wood).toBe(0)
  })

  it('asks again which space G012_EelFarm marks when a cut tree locks the offered ones', () => {
    const session = game((state, player) => {
      onlyLockedSpacesLeft(player, [tree(2, 2)])
      player.minorPlayed.push('G012_EelFarm')
      state.actionSpaces.find(({ id }) => id === 'fishing')!.resources.food = 2
    }, options)
    expect(keys(tileSelection(session.takeAction(0, 'fishing')).selectablePositions)).toEqual(keys(lockedSpaces))
    session.takeAnytimeAction(0, 'cut-fruit-trees')
    const asked = session.commitSelectionChoice(0, { positions: [{ row: 2, col: 2 }] })
    expect(keys(tileSelection(asked).selectablePositions)).toEqual(['2-2'])
    expect(session.commitSelectionChoice(0, { positions: [lockedSpaces[0]] })).toMatchObject({ ok: false })
    expect(session.commitSelectionChoice(0, { positions: [{ row: 2, col: 2 }] })).toMatchObject({ ok: true })
  })

  it('lets H118_LandscapeArchitect plant the wood of a cut tree on its space', () => {
    const session = game((state, player) => {
      revealRoundSpaces(state, 'grain-utilization')
      player.occupationPlayed = ['H118_LandscapeArchitect']
      player.fields = [{ row: 1, col: 4, stacks: [] }]
      player.fruitTrees = [tree(0, 4)]
      player.resources.grain = 1
    }, options)
    const woodSpaces = (response: SessionResponse) => {
      expect(response.ok, response.error).toBe(true)
      if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select'
        || response.interaction.request.farm.farmType !== 'sow') throw new Error('expected a sow selection')
      return keys(response.interaction.request.farm.selectableFields.filter(field => field.allowedCrops.includes('wood')).map(({ tile }) => tile))
    }
    expect(woodSpaces(session.takeAction(0, 'grain-utilization'))).toEqual([])
    session.takeAnytimeAction(0, 'cut-fruit-trees')
    expect(woodSpaces(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }] }))).toContain('0-4')
    expect(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 4, crop: 'wood' }] })).toMatchObject({ ok: true })
    expect(first(session).resources.wood).toBe(0)
  })

  it('does not offer cutting without a tree', () => {
    expect(anytimeIds(game(() => {}, options).getState())).not.toContain('cut-fruit-trees')
  })

  it('turns 1 fruit into 1 food at any time', () => {
    const session = game((_state, player) => { player.resources.fruit = 1 }, options)
    pick(session, session.takeAnytimeAction(0, 'exchange'), '"fruit":1')
    expect(first(session).resources).toMatchObject({ fruit: 0, food: 21 })
  })

  it('lets fruit feed the family', () => {
    const session = game((state, player) => {
      enterHarvestRound(state)
      Object.assign(player.resources, { food: 3, fruit: 1 })
    }, options)
    const response = session.performRoundEnd()
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'feed') throw new Error('expected feeding')
    const fruit = response.interaction.request.exchangeCatalog!.find(entry => entry.from.fruit === 1)!
    expect(fruit.to).toEqual({ food: 1 })
    const fed = session.resolveChoice(0, 'confirm', { selections: [{ sourceId: fruit.sourceId, exchangeIndex: fruit.exchangeIndex, count: 1 }] })
    expect(fed.ok, fed.error).toBe(true)
    expect(first(session).resources).toMatchObject({ fruit: 0, food: 0, begging: 0 })
  })

  it.each(['F083_Ram', 'CWM102_Ram'])('pays the food for %s with fruit', id => {
    const harvest = (fruit: number) => {
      const session = game((state, player) => {
        enterHarvestRound(state)
        player.minorPlayed = [id]
        Object.assign(player.resources, { food: 0, fruit })
      }, options)
      return { session, response: session.performRoundEnd() }
    }
    const { session, response } = harvest(1)
    expect(pick(session, response, '"fruit":1').ok).toBe(true)
    expect(first(session).resources).toMatchObject({ fruit: 0, food: 0 })
    expect(first(session).minorPlayed).toContain(id)
    expect(first(harvest(0).session).minorPlayed).not.toContain(id)
  })

  it('scores fruit, fruit trees and canals', () => {
    const session = game(() => {}, options)
    const player = first(session)
    const score = () => Object.fromEntries(session.withCtx(() => computeScores(session.state))[0]!.categories
      .map(({ key, total }) => [key, total])) as Partial<Record<ScoreCategoryKey, number>>
    const table: [number, number][][] = [
      [[0, -1], [1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [6, 3], [7, 4], [9, 4]],
      [[0, -1], [1, 1], [2, 2], [3, 3], [4, 4], [5, 4]],
      [[0, -1], [2, -1], [3, 1], [4, 1], [5, 2], [6, 2], [7, 3], [8, 3], [9, 4], [12, 4]],
    ]
    for (const [amount, points] of table[0]!) {
      player.resources.fruit = amount
      expect([amount, score().fruits]).toEqual([amount, points])
    }
    for (const [amount, points] of table[1]!) {
      player.fruitTrees = Array.from({ length: amount }, (_, index) => tree(0, index))
      expect([amount, score().fruitTrees]).toEqual([amount, points])
    }
    expect(score().empty).toBe(-8)
    for (const [amount, points] of table[2]!) {
      player.canals = Array.from({ length: amount }, (_, index) => `H-${index}-4`)
      expect([amount, score().canals]).toEqual([amount, points])
    }
  })

  it('offers cutting before scoring only when some set of trees is worth more cut', () => {
    const offersCutting = (response: SessionResponse) => response.interaction.stateId === 'wait'
      && response.interaction.request.kind === 'choice' && JSON.stringify(response.interaction.request.options).includes('cut-fruit-trees')
    const finish = (configure: (player: PlayerState) => void) => {
      const session = game((state, player) => {
        enterHarvestRound(state, 14)
        configure(player)
      }, options)
      let response = session.performRoundEnd()
      for (let step = 0; step < 12 && response.interaction.stateId === 'wait' && !offersCutting(response); step += 1) {
        const { request, playerIndex } = response.interaction
        response = request.kind === 'feed' ? session.resolveChoice(playerIndex, 'confirm', { selections: [] })
          : request.kind === 'heating' ? session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] })
            : session.resolveChoice(playerIndex, '__skip__')
      }
      expect(session.state.gameOver).not.toBe(offersCutting(response))
      return { session, response, offered: offersCutting(response) }
    }
    const row = (count: number, wood: number) =>
      Array.from({ length: count }, (_, index) => tree(index < 5 ? 0 : 1, index < 5 ? index : index - 3, wood))
    const trees = (fruitTrees: FruitTree[], improvements: string[] = []) => (player: PlayerState) => {
      player.fruitTrees = fruitTrees
      player.improvements.push(...improvements)
    }
    expect(finish(trees(row(6, 4))).offered).toBe(false)
    expect(finish(trees(row(3, 4), ['Major_Joinery'])).offered).toBe(false)
    expect(finish(trees(row(9, 1))).offered).toBe(true)

    const summerHouse = (fruitTrees: FruitTree[]) => finish(player => {
      player.houseType = 'stone'
      player.minorPlayed = ['D033_SummerHouse']
      player.fruitTrees = fruitTrees
    }).offered
    const farTrees = [tree(2, 2, 4), tree(2, 3, 4), tree(2, 4, 4), tree(1, 4, 4)]
    expect(summerHouse([...farTrees, tree(2, 1)])).toBe(true)
    expect(summerHouse([...farTrees, tree(1, 3)])).toBe(false)

    const potteryYard = (fruitTrees: FruitTree[]) => finish(player => {
      const used = [...player.roomTiles, ...fruitTrees].map(positionKey)
      player.fields = getFarmyardTilePositions(player).filter(tile => !used.includes(positionKey(tile))).map(tile => ({ ...tile, stacks: [] }))
      player.minorPlayed = ['B031_PotteryYard']
      player.improvements.push('Major_Joinery')
      player.resources.wood = 1
      player.fruitTrees = fruitTrees
    }).offered
    expect(potteryYard([tree(0, 0), tree(2, 1), tree(1, 2), tree(2, 3), tree(0, 3), tree(0, 4)])).toBe(true)
    expect(potteryYard([tree(0, 0), tree(2, 1), tree(1, 2), tree(2, 3), tree(0, 3), tree(1, 4)])).toBe(false)

    const { session, response } = finish(trees(row(6, 4), ['Major_Joinery']))
    tileSelection(pick(session, response, 'cut-fruit-trees'))
    expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 0 }, { row: 0, col: 1 }] })).toMatchObject({ ok: true })
    expect(session.state.gameOver).toBe(true)
    expect(first(session).resources.wood).toBe(8)
  })
})

describe.each(irrigationVariants)('wood of a tree cut right after growth: %s', (_name, options) => {
  const cutAfterGrowth = (configure: (player: PlayerState) => void) => {
    const session = game((state, player) => {
      enterHarvestRound(state)
      player.fruitTrees = [{ ...riverTile, wood: 2 }]
      configure(player)
    }, options)
    expect(session.performRoundEnd().interaction).toMatchObject({ stateId: 'wait', playerIndex: 0 })
    expect(session.state.roundPhase).toBe('harvest')
    tileSelection(session.takeAnytimeAction(0, 'cut-fruit-trees'))
    expect(session.commitSelectionChoice(0, { positions: [riverTile] })).toMatchObject({ ok: true })
    expect(first(session).resources.wood).toBe(3)
    return session
  }
  const startFeeding = (session: GameSession) =>
    session.state.roundPhase === 'harvest' ? session.resolveChoice(0, '__skip__') : session.getState()
  const exchange = (session: GameSession, paid: Partial<Resource>, gained: Partial<Resource>) => {
    const options = choices(session.takeAnytimeAction(0, 'exchange'))
    const trade = options.find(({ effectPreview }) => effectPreview?.kind === 'resourceExchange'
      && isDeepStrictEqual([effectPreview.resourcesPaid, effectPreview.resourcesGained], [paid, gained]))!
    return session.resolveChoice(0, trade.value)
  }

  it.each([
    ['C055_Studio', 2, 0, 'wood'],
    ['F026_Baguette', 0, 1, 'action-pay'],
  ] as const)('pays for %s when the feeding phase starts', (card, food, grain, option) => {
    const session = cutAfterGrowth(player => {
      player.minorPlayed = [card]
      player.improvements = ['Major_ClayOven']
      Object.assign(player.resources, { food, grain })
    })
    answerHarvest(session, pick(session, startFeeding(session), option))
    expect(first(session).resources).toMatchObject({ wood: 2, begging: 0 })
  })

  it('becomes food through several conversions', () => {
    const session = cutAfterGrowth(player => {
      player.occupationPlayed = ['H125_Dockworker']
      player.resources.food = 3
    })
    exchange(session, { wood: 3 }, { grain: 1 })
    expect(startFeeding(session).interaction).toMatchObject({ playerIndex: 0, request: { kind: 'feed', remaining: 1 } })
    answerHarvest(session, session.resolveChoice(0, 'confirm', { selections: [{ sourceId: '__basic__', exchangeIndex: 0, count: 1 }] }))
    expect(first(session).resources).toMatchObject({ wood: 0, grain: 0, begging: 0 })
  })
})

describe('fruit trees and heating with Farmers of the Moor', () => {
  const cold = (fruitTrees: FruitTree[]) => {
    const session = game((state, player) => {
      enterHarvestRound(state)
      player.resources.fuel = 0
      player.fruitTrees = fruitTrees
    }, moorOptions)
    return { session, response: session.performRoundEnd() }
  }
  const heating = { stateId: 'wait', playerIndex: 0, request: { kind: 'heating', required: 2 } }

  it('lets a player who kept the tree after growth cut it for firewood while the heating is open', () => {
    const { session, response: grown } = cold([tree(0, 2, 3)])
    expect(choices(grown).map(({ value }) => value)).toContain('__skip__')
    const response = session.resolveChoice(0, '__skip__')
    expect(response.interaction).toMatchObject(heating)
    expect(anytimeIds(response)).toContain('cut-fruit-trees')
    tileSelection(session.takeAnytimeAction(0, 'cut-fruit-trees'))
    const cut = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] })
    expect(cut.ok, cut.error).toBe(true)
    expect(cut.interaction).toMatchObject(heating)
    expect(first(session).resources).toMatchObject({ wood: 3, fuel: 0 })
    const heated = session.resolveChoice(0, 'confirm', { fuelUsed: 2, selections: [{ sourceId: '__basic__', exchangeIndex: 2, count: 2 }] })
    expect(heated.ok, heated.error).toBe(true)
    expect(first(session)).toMatchObject({ resources: { wood: 1, fuel: 0 }, sickWorkerIds: [] })
  })

  it('goes straight to heating for a player without trees', () => {
    expect(cold([]).response.interaction).toMatchObject(heating)
  })
})

describe('scoring horses with both expansions', () => {
  it.each([
    [0, { cattle: 5 }, -1],
    [4, {}, 0],
    [4, { sheep: 2, cattle: 3 }, 3],
    [2, { boar: 6 }, 2],
  ] as const)('%i horses next to %o score %i', (horse, animals, points) => {
    const session = game((_state, player) => { Object.assign(player.resources, { horse, ...animals }) }, moorOptions)
    const [summary] = session.withCtx(() => computeScores(session.state))
    expect(summary!.categories.find(({ key }) => key === 'horses')?.total).toBe(points)
  })

  it('counts every horse without Irrigation', () => {
    const session = createWorkSession({ options: moorOptions, configure: state => { state.players[0]!.resources.horse = 4 } })
    sessions.push(session)
    const [summary] = session.withCtx(() => computeScores(session.state))
    expect(summary!.categories.find(({ key }) => key === 'horses')?.total).toBe(4)
    expect(summary!.categories.map(({ key }) => key)).not.toEqual(expect.arrayContaining(['fruits']))
  })
})

describe('games without Irrigation', () => {
  it('have no fruit, cider, trees or action spaces for them', () => {
    const session = createWorkSession()
    sessions.push(session)
    expect(first(session).resources).not.toHaveProperty('fruit')
    expect(first(session).resources).not.toHaveProperty('cider')
    expect(first(session).fruitTrees).toBeUndefined()
    expect(session.state.actionSpaces.map(({ id }) => id)).not.toEqual(expect.arrayContaining(['fruit-seeds']))
    expect(anytimeIds(session.getState())).not.toContain('cut-fruit-trees')
  })
})
