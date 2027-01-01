import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { ActionFlow, FruitTree, GameState, PlayerState } from '../../shared/contract/types'
import type { CardImpl } from '../../shared/cards/registry'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { answerHarvest, createIrrigationGame, enterHarvestRound, irrigationVariants, ownMill, playFromHand } from './_helpers/irrigation-fixtures'
import { forkSession, loadTestCardImpls } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const game = (configure: (state: GameState, player: PlayerState) => void, options: InitialStateOptions = {}, impls: Record<string, CardImpl> = {}) => {
  const session = createIrrigationGame(configure, options)
  sessions.push(session)
  return loadTestCardImpls(session, impls)
}
const tree = (row: number, col: number, wood = 1): FruitTree => ({ row, col, wood })
const first = (session: GameSession) => session.state.players[0]!
const ok = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  return response
}
const choices = (response: SessionResponse) => {
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') throw new Error(JSON.stringify(response.interaction))
  return response.interaction.request.options
}
const payments = (response: SessionResponse) => choices(ok(response)).map(({ effectPreview }) =>
  effectPreview?.kind === 'payment'
    ? Object.fromEntries(Object.entries(effectPreview.resourcesPaid ?? {}).filter(([, amount]) => amount))
    : effectPreview)
const pickPayment = (session: GameSession, response: SessionResponse, paid: Record<string, number>) => {
  const option = choices(response).find(({ effectPreview }) => effectPreview?.kind === 'payment'
    && JSON.stringify(Object.entries(effectPreview.resourcesPaid ?? {}).filter(([, amount]) => amount).sort()) === JSON.stringify(Object.entries(paid).sort()))
  if (!option) throw new Error(`no payment ${JSON.stringify(paid)} in ${JSON.stringify(payments(response))}`)
  return ok(session.resolveChoice(0, option.value))
}
const TEST_CARD = 'C049_BeerStall'
const grants = (flow: ActionFlow): Record<string, CardImpl> => ({
  [TEST_CARD]: {
    listeners: [{
      id: 'test-grant', cardIds: [TEST_CARD], actionSpaces: ['day-laborer'], phases: ['before'],
      handler: () => ({ sourceCard: TEST_CARD, flow: { ...flow, sourceCard: TEST_CARD } }),
    }],
    reaches: [],
  },
})
const selection = (response: SessionResponse) => {
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'selection'
    || response.interaction.request.selection.kind !== 'farm-position') throw new Error(JSON.stringify(response.interaction))
  return response.interaction.request.selection
}

describe.each(irrigationVariants)('fruit trees that cards change: %s', (_name, options) => {
  const harvested = (cards: string[], trees: FruitTree[], canals: string[] = []) => {
    const session = game((state, player) => {
      player.minorPlayed = cards
      player.fruitTrees = trees
      player.canals = canals
      enterHarvestRound(state)
    }, options)
    answerHarvest(session)
    return { trees: first(session).fruitTrees!.map(({ wood }) => wood), fruit: first(session).resources.fruit }
  }

  it('W116_PlumOrchard stops trees at level 3 and treats them as full', () => {
    expect(harvested(['W116_PlumOrchard'], [tree(0, 4, 1)], ['H-1-4', 'V-0-4'])).toEqual({ trees: [3], fruit: 1 })
    expect(harvested(['W116_PlumOrchard'], [tree(0, 4, 3)])).toEqual({ trees: [3], fruit: 1 })
    expect(harvested([], [tree(0, 4, 3)])).toEqual({ trees: [4], fruit: 0 })
  })

  it('W116_PlumOrchard keeps the wood of a tree that was level 4 before, and a dry tree yields nothing', () => {
    expect(harvested(['W116_PlumOrchard'], [tree(0, 4, 4), tree(0, 1, 4)])).toEqual({ trees: [4, 4], fruit: 1 })
  })

  it('W116_PlumOrchard makes level-3 trees count for W112_EarlyHarvest', () => {
    const fruit = (cards: string[]) => {
      const session = game((_state, player) => {
        player.minorPlayed = cards
        player.minorHand = ['W112_EarlyHarvest']
        player.fruitTrees = [tree(0, 4, 3), tree(1, 4, 2)]
      }, options)
      playFromHand(session, 'W112_EarlyHarvest')
      return first(session).resources.fruit
    }
    expect([fruit(['W116_PlumOrchard']), fruit([])]).toEqual([1, 0])
  })

  it('W044_SpringBlossom yields 2 fruit from each full tree in the harvest only', () => {
    expect(harvested(['W044_SpringBlossom'], [tree(0, 4, 4), tree(1, 4, 4), tree(2, 4, 1)])).toEqual({ trees: [4, 4, 2], fruit: 4 })
    expect(harvested(['W044_SpringBlossom'], [tree(0, 2, 4)])).toEqual({ trees: [4], fruit: 0 })
    expect(harvested(['W044_SpringBlossom', 'W116_PlumOrchard'], [tree(0, 4, 3)])).toEqual({ trees: [3], fruit: 2 })
    const session = game((state, player) => {
      player.minorPlayed = ['W044_SpringBlossom']
      player.minorHand = ['E025_BumperCrop']
      player.fruitTrees = [tree(0, 4, 4)]
      player.fields = [{ row: 1, col: 4, stacks: [{ kind: 'grain', remaining: 2 }] }, { row: 2, col: 4, stacks: [{ kind: 'grain', remaining: 2 }] }]
      void state
    }, options)
    playFromHand(session, 'E025_BumperCrop')
    expect(first(session).resources).toMatchObject({ fruit: 1, grain: 2 })
  })
})

describe.each(irrigationVariants)('W043 Natural Philosophy: %s', (_name, options) => {
  const plant = (fruit: number, food: number, configure: (state: GameState, player: PlayerState) => void = () => {}) => game((state, player) => {
    player.minorPlayed = ['W043_NaturalPhilosophy']
    Object.assign(player.resources, { fruit, food })
    configure(state, player)
  }, options)
  const positions = (count: number) => ({ positions: [{ row: 0, col: 4 }, { row: 1, col: 4 }, { row: 2, col: 4 }].slice(0, count) })

  it('positive: offers to pay 1 food in place of 1 fruit, for one tree only', () => {
    const session = plant(2, 5)
    const opened = ok(session.takeAction(0, 'fruit-utilization'))
    expect(opened.interaction.stateId === 'wait' && opened.interaction.request.kind === 'selection' && opened.interaction.request.selection.maxSelections).toBe(3)
    const asked = session.commitSelectionChoice(0, positions(2))
    expect(payments(asked)).toEqual(expect.arrayContaining([{ fruit: 2 }, { fruit: 1, food: 1 }]))
    expect(first(session).fruitTrees).toEqual([])
    const restored = forkSession(session)
    sessions.push(restored)
    for (const entry of [session, restored]) {
      pickPayment(entry, entry.getState(), { fruit: 1, food: 1 })
      expect(first(entry).fruitTrees).toEqual([tree(0, 4), tree(1, 4)])
      expect(first(entry).resources).toMatchObject({ fruit: 1, food: 4 })
    }
    expect(session.undoAction().ok).toBe(true)
    expect(first(session).fruitTrees).toEqual([])
    expect(first(session).resources).toMatchObject({ fruit: 2, food: 5 })
  })

  it('positive: opens the space without fruit, and pays without a question when only one payment is left', () => {
    const session = plant(0, 1)
    ok(session.takeAction(0, 'fruit-utilization'))
    ok(session.commitSelectionChoice(0, positions(1)))
    expect(first(session).resources).toMatchObject({ fruit: 0, food: 0 })
    expect(first(session).fruitTrees).toEqual([tree(0, 4)])
  })

  it('shows the food in the price where the space offers a choice', () => {
    const prices = (fruit: number, cards = ['W043_NaturalPhilosophy']) => {
      const session = plant(fruit, 4, (state, player) => {
        player.minorPlayed = cards
        player.minorHand = ['A041_VegetableSlicer', '__test_placeholder__']
        player.resources.wood = 5
        ownMill(state, 1, 'Orchard', 'fruit-utilization')
      })
      const option = choices(ok(session.takeAction(0, 'fruit-utilization'))).find(({ labelKey }) => labelKey === 'actions.plant-fruit-trees.name')
      return option?.effectPreview
    }
    const paid = (...options: Record<string, number>[]) => options.map(resourcesPaid => expect.objectContaining({
      kind: 'payment', resourcesPaid: expect.objectContaining({ food: 0, fruit: 0, ...resourcesPaid }),
    }))
    expect(prices(0)).toMatchObject({ kind: 'actionCosts', options: [{ amount: 1, paymentOptions: paid({ food: 1 }) }] })
    expect(prices(1)).toMatchObject({ kind: 'actionCosts', options: [
      { amount: 1, paymentOptions: expect.arrayContaining(paid({ food: 1 }, { fruit: 1 })) },
      { amount: 2, paymentOptions: paid({ fruit: 1, food: 1 }) },
    ] })
    expect(prices(1, [])).toMatchObject({ kind: 'unitCost', resourcesPaid: { fruit: 1 } })
  })

  it('positive: also on the space that the Orchard Mill covers', () => {
    const session = plant(0, 1, state => ownMill(state, 1, 'Orchard', 'fruit-utilization'))
    const response = ok(session.takeAction(0, 'fruit-utilization'))
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
      ok(session.resolveChoice(0, choices(response).find(option => JSON.stringify(option).includes('plant-fruit-trees'))!.value))
    }
    ok(session.commitSelectionChoice(0, positions(1)))
    expect(first(session).resources).toMatchObject({ fruit: 0, food: 0 })
  })

  const fieldRows = (rows: number[]) => rows.map(row => ({ row, col: 4, stacks: [{ kind: 'grain' as const, remaining: 3 }] }))
  const beginPaying = (session: GameSession, tile: { row: number; col: number }) => {
    ok(session.takeAction(0, 'fruit-utilization'))
    expect(payments(session.commitSelectionChoice(0, { positions: [tile] }))).toHaveLength(2)
    return choices(session.getState()).map(({ value }) => value)
  }
  const expectClosedPayment = (session: GameSession, offers: string[]) => {
    expect(choices(session.getState()).every(({ disabled }) => disabled)).toBe(true)
    for (const offer of offers) expect(session.resolveChoice(0, offer).ok).toBe(false)
  }

  it('negative: does not plant on a space that a field took while the payment was open', () => {
    const session = plant(2, 5, (_state, player) => {
      player.minorPlayed.push('C018_RollOverPlow')
      player.fields = fieldRows([0, 1, 2])
    })
    const offers = beginPaying(session, { row: 0, col: 3 })
    ok(session.takeAnytimeAction(0, 'C18-roll-over-plow-anytime'))
    ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }] }))
    ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 3 } }))
    expectClosedPayment(session, offers)
    expect(first(session).fruitTrees).toEqual([])
    expect(first(session).resources).toMatchObject({ fruit: 2, food: 5 })
  })

  it('negative: does not plant away from the trees when their link is cut while the payment is open', () => {
    const session = plant(2, 5, (_state, player) => { player.fruitTrees = [tree(0, 4), tree(0, 3)] })
    const offers = beginPaying(session, { row: 0, col: 2 })
    ok(session.takeAnytimeAction(0, 'cut-fruit-trees'))
    ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }] }))
    expectClosedPayment(session, offers)
    expect(first(session).fruitTrees).toEqual([tree(0, 4)])
  })

  it('takes food for one tree per use, also when B038_FutureBuildingSite then frees more spaces', () => {
    const plantTwice = (fruit: number) => {
      const session = plant(fruit, 5, (_state, player) => {
        const locked = [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }]
        player.minorPlayed.push('B038_FutureBuildingSite')
        player.cardStates.B038_FutureBuildingSite = { extraData: { locked } }
        player.fields = [2, 3, 4].flatMap(col => fieldRows([0, 1, 2]).map(entry => ({ ...entry, col })))
      })
      ok(session.takeAction(0, 'fruit-utilization'))
      const asked = ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 1 }] }))
      return { session, asked }
    }
    const dry = plantTwice(0)
    expect(first(dry.session).resources).toMatchObject({ fruit: 0, food: 4 })
    expect(JSON.stringify(dry.asked.interaction)).not.toContain('plant-fruit-trees')

    const { session, asked } = plantTwice(1)
    let response = pickPayment(session, asked, { fruit: 1 })
    response = ok(session.resolveChoice(0, choices(response).find(({ value }) => value !== '__skip__')!.value))
    expect(selection(response).maxSelections).toBe(1)
    ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 0 }] }))
    expect(first(session).resources).toMatchObject({ fruit: 0, food: 4 })
    expect(first(session).fruitTrees).toEqual([tree(0, 1), tree(0, 0)])
  })

  it('negative: without the card or in the hand the space stays closed without fruit', () => {
    const session = game((_state, player) => {
      player.minorHand = ['W043_NaturalPhilosophy']
      Object.assign(player.resources, { fruit: 0, food: 5 })
    }, options)
    expect(session.takeAction(0, 'fruit-utilization').ok).toBe(false)
  })
})

describe.each(irrigationVariants)('W093 Solid Substitute: %s', (_name, options) => {
  const EDGES = ['H-1-4', 'H-1-3', 'H-1-2', 'H-1-1']
  const build = (goods: Record<string, number>, configure: (state: GameState, player: PlayerState) => void = () => {}) => game((state, player) => {
    player.minorPlayed = ['W093_SolidSubstitute']
    Object.assign(player.resources, { wood: 0, ...goods })
    configure(state, player)
  }, options)

  it('positive: pays canals with any mix of wood, reed and stone', () => {
    const session = build({ wood: 1, reed: 1, stone: 1 })
    ok(session.takeAction(0, 'irrigation'))
    ok(session.commitSelectionChoice(0, { edges: EDGES.slice(0, 3) }))
    expect(first(session).canals).toEqual(EDGES.slice(0, 3))
    expect(first(session).resources).toMatchObject({ wood: 0, reed: 0, stone: 0, clay: 1 })
  })

  it('positive: lets the player choose the mix, before the canals are built', () => {
    const session = build({ wood: 2, reed: 2 })
    ok(session.takeAction(0, 'irrigation'))
    const asked = session.commitSelectionChoice(0, { edges: EDGES.slice(0, 2) })
    expect(payments(asked)).toHaveLength(3)
    expect(first(session).canals).toEqual([])
    const restored = forkSession(session)
    sessions.push(restored)
    pickPayment(restored, restored.getState(), { reed: 2 })
    expect(first(restored).resources).toMatchObject({ wood: 2, reed: 0, clay: 1 })
    expect(first(restored).canals).toEqual(EDGES.slice(0, 2))
  })

  it('never asks for more goods than there are canals', () => {
    const offered = (goods: Record<string, number>, canals: number) => {
      const session = build(goods)
      ok(session.takeAction(0, 'irrigation'))
      return { session, asked: ok(session.commitSelectionChoice(0, { edges: EDGES.slice(0, canals) })) }
    }
    const rich = { wood: 2, reed: 5, stone: 5 }
    expect(payments(offered(rich, 1).asked)).toHaveLength(3)
    expect(payments(offered(rich, 1).asked)).toEqual(expect.arrayContaining([{ wood: 1 }, { reed: 1 }, { stone: 1 }]))
    const two = payments(offered(rich, 2).asked)
    expect(two).toHaveLength(6)
    expect(two.map(paid => Object.values(paid as Record<string, number>).reduce((sum, count) => sum + count, 0))).toEqual(Array(6).fill(2))
    const { session } = offered({ reed: 3 }, 1)
    expect(first(session).canals).toEqual(EDGES.slice(0, 1))
    expect(first(session).resources).toMatchObject({ wood: 0, reed: 2 })
  })

  it('positive: also with the 4 canals of the Drainage Mill', () => {
    const session = build({ stone: 4 }, state => ownMill(state, 1, 'Drainage', 'irrigation'))
    ok(session.takeAction(0, 'irrigation'))
    const response = ok(session.commitSelectionChoice(0, { edges: EDGES }))
    expect(first(session).canals).toEqual(EDGES)
    expect(choices(response)).toHaveLength(3)
    expect(first(session).resources.stone).toBe(0)
  })

  it('negative: clay does not pay, and other players still need wood', () => {
    expect(build({ clay: 3 }).takeAction(0, 'irrigation').ok).toBe(false)
    const other = build({}, state => { state.currentPlayerIndex = 1; Object.assign(state.players[1]!.resources, { wood: 0, stone: 3 }) })
    expect(other.takeAction(1, 'irrigation').ok).toBe(false)
  })
})

describe.each(irrigationVariants)('planting, cutting and growing that a card grants: %s', (_name, options) => {
  const granted = (flow: ActionFlow, trees: FruitTree[], goods: Record<string, number> = {}) => {
    const session = game((_state, player) => {
      player.minorPlayed = [TEST_CARD]
      player.fruitTrees = trees
      Object.assign(player.resources, { food: 0, fruit: 0, wood: 0, ...goods })
    }, options, grants(flow))
    return { session, opened: ok(session.takeAction(0, 'day-laborer')) }
  }

  it('plants a free tree of the given level on the allowed spaces', () => {
    const allowedTiles = [{ row: 0, col: 4 }, { row: 1, col: 4 }]
    const { session, opened } = granted({
      type: 'leaf', actionId: 'plant-fruit-trees', actionContext: { exactCost: { max: 1 }, treeLevel: 3, allowedTiles },
    }, [])
    expect(selection(opened)).toMatchObject({ selectablePositions: allowedTiles, maxSelections: 1 })
    expect(session.commitSelectionChoice(0, { positions: [{ row: 2, col: 4 }] }).ok).toBe(false)
    expect(session.commitSelectionChoice(0, { positions: allowedTiles }).ok).toBe(false)
    ok(session.commitSelectionChoice(0, { positions: [{ row: 1, col: 4 }] }))
    expect(first(session).fruitTrees).toEqual([tree(1, 4, 3)])
    expect(first(session).resources).toMatchObject({ fruit: 0, food: 2 })
  })

  it('charges the price of the card and keeps the rule that trees touch', () => {
    const { session, opened } = granted({
      type: 'leaf', actionId: 'plant-fruit-trees', actionContext: { exactCost: { wood: 1, max: 1 } },
    }, [tree(0, 4)], { wood: 2 })
    expect(selection(opened).selectablePositions).toEqual([{ row: 0, col: 3 }, { row: 1, col: 4 }])
    ok(session.commitSelectionChoice(0, { positions: [{ row: 1, col: 4 }] }))
    expect(first(session).fruitTrees).toEqual([tree(0, 4), tree(1, 4)])
    expect(first(session).resources).toMatchObject({ fruit: 0, wood: 1 })
  })

  it('cuts at most the granted number of trees', () => {
    const { session, opened } = granted({ type: 'leaf', actionId: 'cut-fruit-trees', actionContext: { max: 1 } }, [tree(0, 4, 2), tree(1, 4, 3)])
    expect(selection(opened).maxSelections).toBe(1)
    expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }, { row: 1, col: 4 }] }).ok).toBe(false)
    ok(session.commitSelectionChoice(0, { positions: [{ row: 1, col: 4 }] }))
    expect(first(session).fruitTrees).toEqual([tree(0, 4, 2)])
    expect(first(session).resources.wood).toBe(3)
  })

  it('grows the chosen trees, and a tree that passes the full level yields 1 fruit', () => {
    const grow = (trees: FruitTree[], positions: { row: number; col: number }[], actionContext = {}) => {
      const { session, opened } = granted({ type: 'leaf', actionId: 'grow-fruit-trees', actionContext: { levels: 2, ...actionContext } }, trees)
      const offered = selection(opened).selectablePositions.length
      ok(session.commitSelectionChoice(0, { positions }))
      return { offered, trees: first(session).fruitTrees!.map(({ wood }) => wood), fruit: first(session).resources.fruit }
    }
    expect(grow([tree(0, 2, 1), tree(0, 3, 3)], [{ row: 0, col: 2 }])).toEqual({ offered: 2, trees: [3, 3], fruit: 0 })
    expect(grow([tree(0, 2, 1), tree(0, 3, 3)], [{ row: 0, col: 2 }, { row: 0, col: 3 }])).toEqual({ offered: 2, trees: [3, 4], fruit: 1 })
    expect(grow([tree(0, 2, 1), tree(0, 3, 4)], [{ row: 0, col: 2 }], { growingOnly: true })).toEqual({ offered: 1, trees: [3, 4], fruit: 0 })
  })

  it('charges growth by tree, and lets the food at hand limit it', () => {
    const { session, opened } = granted({ type: 'leaf', actionId: 'grow-fruit-trees', actionContext: { levels: 1, exactCost: { food: 1, max: 3 } } },
      [tree(0, 2, 1), tree(0, 3, 1), tree(1, 3, 1), tree(1, 4, 1)], { food: 2 })
    expect(selection(opened)).toMatchObject({ maxSelections: 2 })
    ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }, { row: 1, col: 4 }] }))
    expect(first(session).fruitTrees!.map(({ wood }) => wood)).toEqual([1, 2, 1, 2])
    expect(first(session).resources.food).toBe(2)
    ok(session.undoAction())
    expect(first(session).fruitTrees!.map(({ wood }) => wood)).toEqual([1, 1, 1, 1])
  })

  it('takes the only space without a question when the card asks for that', () => {
    const only = { autoResolveSingleSelection: true, allowedTiles: [{ row: 0, col: 4 }] }
    const grown = granted({ type: 'leaf', actionId: 'grow-fruit-trees', actionContext: { levels: 1, ...only } }, [tree(0, 4, 1), tree(1, 4, 1)])
    expect(first(grown.session).fruitTrees).toEqual([tree(0, 4, 2), tree(1, 4, 1)])
    const cut = granted({ type: 'leaf', actionId: 'cut-fruit-trees', actionContext: only }, [tree(0, 4, 3), tree(1, 4, 1)])
    expect(first(cut.session).resources.wood).toBe(3)
    const planted = granted({ type: 'leaf', actionId: 'plant-fruit-trees', actionContext: { exactCost: { max: 1 }, ...only } }, [])
    expect(first(planted.session).fruitTrees).toEqual([tree(0, 4)])
    for (const { session } of [grown, cut, planted]) expect(first(session).resources.food).toBe(2)
  })

  it('does not limit cutting trees at any time by the limits of the open prompt', () => {
    const { session } = granted({ type: 'leaf', actionId: 'grow-fruit-trees', actionContext: { max: 1, allowedTiles: [{ row: 0, col: 4 }] } },
      [tree(0, 4, 2), tree(1, 4, 3), tree(2, 4, 1)])
    expect(selection(ok(session.takeAnytimeAction(0, 'cut-fruit-trees')))).toMatchObject({ maxSelections: 3 })
    const back = ok(session.commitSelectionChoice(0, { positions: [{ row: 1, col: 4 }, { row: 2, col: 4 }] }))
    expect(first(session).resources.wood).toBe(4)
    expect(selection(back)).toMatchObject({ selectablePositions: [{ row: 0, col: 4 }], maxSelections: 1 })
  })
})

describe.each(irrigationVariants)('another use of a space that a card offers: %s', (_name, options) => {
  const offered = (cardId: string, spaceId: string, goods: Record<string, number>, payload: Record<string, unknown>) => {
    const session = game((state, player) => {
      state.round = 7
      player.minorPlayed = [cardId]
      player.occupationPlayed = ['F151_SundayWorker']
      Object.assign(player.resources, { wood: 0, fruit: 0, ...goods })
    }, options)
    ok(session.takeAction(0, spaceId))
    return JSON.stringify(choices(ok(session.commitSelectionChoice(0, payload))))
  }

  it('shows the price that the card allows', () => {
    const canals = offered('W093_SolidSubstitute', 'irrigation', { stone: 3, food: 1 }, { edges: ['H-1-4'] })
    expect(canals).toContain('"kind":"actionCosts","actionNameKey":"actions.build-canals.name","options":[{"amount":1')
    const trees = offered('W043_NaturalPhilosophy', 'fruit-utilization', { food: 3 }, { positions: [{ row: 0, col: 4 }] })
    expect(trees).toContain('"kind":"actionCosts","actionNameKey":"actions.plant-fruit-trees.name","options":[{"amount":1')
  })
})
