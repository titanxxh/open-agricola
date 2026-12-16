import { afterEach, describe, expect, it } from 'vitest'
import { getWorkerHeldOnCard } from '../../shared/cards/helpers/card-held-workers'
import { emptyResources } from '../../shared/contract/state-constants'
import type { GameState } from '../../shared/contract/types'
import { setActiveWorkerCount } from '../../shared/domain/player'
import { findActionSpaceById } from '../../shared/domain/space'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { choose, playImprovement } from './_helpers/card-play-lifecycle'
import { chooseBranch, confirmTurns, flOptions } from './_helpers/classic-fl'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'CFL008_WoodenDraisine'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const game = (configure?: (state: GameState) => void, playerCount = 2) => {
  const session = createWorkSession({ seed: 8, options: { playerCount }, configure(state) {
    const owner = state.players[0]!
    owner.minorPlayed = [CARD_ID]
    for (const space of state.actionSpaces) space.resources = { ...emptyResources }
    findActionSpaceById(state, 'forest')!.resources.wood = 5
    findActionSpaceById(state, 'clay-pit')!.resources.clay = 4
    configure?.(state)
  } })
  sessions.push(session)
  return session
}

const pickUse = (session: GameSession, response: SessionResponse, draisine = true) => {
  const options = flOptions(response)
  expect(options.length, JSON.stringify(response.interaction)).toBe(2)
  const option = options.find(choice => (choice.sourceCard === CARD_ID) === draisine)
  expect(option, JSON.stringify(options)).toBeDefined()
  return confirmTurns(session, choose(session, response, option!.value))
}

describe('Wooden Draisine', () => {
  it.each([true, false])('offers one Sunday Worker repeat for both collections, accepted=%s', accept => {
    const sunday = 'CWM048_SundayWorker'
    const session = game(state => {
      state.round = 7
      state.players[0]!.occupationPlayed = [sunday]
      state.players[0]!.resources.food = 2
    })
    const offer = pickUse(session, session.takeAction(0, 'forest'))
    const option = flOptions(offer).find(o => o.sourceCard === sunday)
    expect(option).toBeDefined()
    const result = confirmTurns(session, choose(session, offer, accept ? option!.value : '__skip__'))
    expect(result.interaction.stateId).toBe('idle')
    expect(result.state.players[0]!.resources).toMatchObject(accept
      ? { food: 1, wood: 6, clay: 4 }
      : { food: 2, wood: 3, clay: 2 })
    expect(findActionSpaceById(result.state, 'forest')!.resources.wood).toBe(2)
    expect(findActionSpaceById(result.state, 'clay-pit')!.resources.clay).toBe(2)
    expect(result.state.events.filter(e => e.type === 'worker.placed')).toHaveLength(1)
  })

  it.each([
    { wood: 2, clay: 4, result: { wood: 0, clay: 4 } },
    { wood: 5, clay: 2, result: { wood: 6, clay: 0 } },
  ])('does not double goods left on the spaces with $wood wood and $clay clay', ({ wood, clay, result }) => {
    const sunday = 'CWM048_SundayWorker'
    const session = game(state => {
      state.round = 7
      state.players[0]!.occupationPlayed = [sunday]
      state.players[0]!.resources.food = 1
      findActionSpaceById(state, 'forest')!.resources.wood = wood
      findActionSpaceById(state, 'clay-pit')!.resources.clay = clay
    })
    const offer = pickUse(session, session.takeAction(0, 'forest'))
    const option = flOptions(offer).find(o => o.sourceCard === sunday)!
    const paid = confirmTurns(session, choose(session, offer, option.value))
    expect(paid.state.players[0]!.resources).toMatchObject({ ...result, food: 0 })
    expect(findActionSpaceById(paid.state, 'forest')!.resources.wood).toBe(2)
    expect(findActionSpaceById(paid.state, 'clay-pit')!.resources.clay).toBe(2)
  })

  it('takes three wood and two clay with one person, blocking both spaces until returning home', () => {
    const session = game()
    const owner = session.state.players[0]!
    const result = pickUse(session, session.takeAction(0, 'forest'))
    expect(result.interaction.stateId).toBe('idle')
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 3, clay: 2 })
    expect(findActionSpaceById(result.state, 'forest')).toMatchObject({
      resources: { wood: 2 }, takenBy: [{ playerId: owner.id, workerId: '1' }],
    })
    expect(findActionSpaceById(result.state, 'clay-pit')).toMatchObject({
      resources: { clay: 2 }, takenBy: [{ playerId: owner.id, workerId: '1', synthetic: { sourceCard: CARD_ID } }],
    })
    expect(result.state.events.filter(event => event.type === 'actionSpace.useStarted')).toMatchObject([
      { spaceId: 'forest', newPlacement: true }, { spaceId: 'clay-pit', newPlacement: false },
    ])
    expect(result.state.log).toContainEqual(expect.objectContaining({ key: 'log.placeFarmer', playerId: owner.id }))
    expect(session.getActionAvailability(1)['clay-pit']).toBe(false)
    assertRejectedUnchanged(session, () => session.takeAction(1, 'clay-pit'))

    confirmTurns(session, session.takeAction(1, 'grain-seeds'))
    confirmTurns(session, session.takeAction(0, 'day-laborer'))
    const next = autoAdvanceRoundEnd(session, { initialResponse: session.takeAction(1, 'meeting-place') })
    expect(next.state.round).toBe(2)
    for (const id of ['forest', 'clay-pit']) expect(findActionSpaceById(next.state, id)!.takenBy).toEqual([])
  })

  it('uses one placement for Catcher and shares that person’s receipt across two distinct space uses', () => {
    const session = game(state => {
      state.players[0]!.occupationPlayed = ['A107_Catcher']
      findActionSpaceById(state, 'clay-pit')!.resources.clay = 5
    })
    const owner = session.state.players[0]!
    const startingFood = owner.resources.food
    const result = pickUse(session, session.takeAction(0, 'forest'))
    const uses = result.state.events.filter(event => event.type === 'actionSpace.useStarted')
    const personUse = { workerId: '1', placementOrdinal: 1 }
    expect(uses).toMatchObject([
      { spaceId: 'forest', newPlacement: true, personUse },
      { spaceId: 'clay-pit', newPlacement: false, personUse },
    ])
    expect(uses[0]!.useId).not.toBe(uses[1]!.useId)
    expect(result.state.events.filter(event => event.type === 'worker.placed')).toHaveLength(1)
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 3, clay: 3, food: startingFood + 1 })
    expect(result.state.events.filter(event => event.type === 'resource.moved' && event.sourceCardId === 'A107_Catcher'))
      .toMatchObject([{ resources: { food: 1 } }])
  })

  it('chooses what to leave on both mixed spaces after Chemist puts clay on Forest', () => {
    const session = game(state => {
      state.currentPlayerIndex = 1
      state.players[1]!.occupationPlayed = ['CWM009_Chemist']
      state.players[1]!.resources.clay = 1
      findActionSpaceById(state, 'reed-bank')!.resources.wood = 1
      findActionSpaceById(state, 'clay-pit')!.resources.food = 2
    })
    const startingFood = session.state.players[0]!.resources.food
    const chemist = session.takeAction(1, 'reed-bank')
    const target = flOptions(chemist).find(option => option.labelKey === 'actions.forest.name')
    expect(target, JSON.stringify(chemist.interaction)).toBeDefined()
    const placed = confirmTurns(session, choose(session, chemist, target!.value))
    expect(placed.state.events).toContainEqual(expect.objectContaining({
      type: 'resource.moved', sourceCardId: 'CWM009_Chemist', resources: { clay: 1 },
      from: { kind: 'player', playerId: 'p2' }, to: { kind: 'actionSpace', spaceId: 'forest' },
    }))

    const forest = pickUse(session, session.takeAction(0, 'forest'))
    const promptKey = 'ui.cards.CFL008_WoodenDraisine.leaveTwo'
    expect(forest.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, promptKey })
    expect(flOptions(forest)).toEqual(expect.arrayContaining([
      expect.objectContaining({ value: 'leave:wood:wood', labelKey: 'actions.forest.name', effectPreview: { kind: 'resourceBundle', resources: { wood: 2 } } }),
      expect.objectContaining({ value: 'leave:wood:clay', effectPreview: { kind: 'resourceBundle', resources: { wood: 1, clay: 1 } } }),
    ]))
    const clay = choose(session, forest, 'leave:wood:wood')
    expect(clay.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, promptKey })
    expect(flOptions(clay)).toContainEqual(expect.objectContaining({
      value: 'leave:clay:food', labelKey: 'actions.clay-pit.name', effectPreview: { kind: 'resourceBundle', resources: { clay: 1, food: 1 } },
    }))
    const result = confirmTurns(session, choose(session, clay, 'leave:clay:food'))
    expect(result.interaction.stateId).toBe('idle')
    expect(findActionSpaceById(result.state, 'forest')!.resources).toMatchObject({ wood: 2, clay: 0 })
    expect(findActionSpaceById(result.state, 'clay-pit')!.resources).toMatchObject({ clay: 1, food: 1 })
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 3, clay: 4, food: startingFood + 1 })
    expect(result.state.events.filter(event => event.type === 'resource.moved' && event.reason === 'collect'
      && event.to.kind === 'player' && event.to.playerId === 'p1')).toMatchObject([
      { from: { kind: 'actionSpace', spaceId: 'forest' }, resources: { wood: 3, clay: 1 } },
      { from: { kind: 'actionSpace', spaceId: 'clay-pit' }, resources: { clay: 3, food: 1 } },
    ])
  })

  it.each(['forest', 'clay-pit'])('offers Carpenter’s Bench for the wood taken from mixed Forest when starting on %s', first => {
    const bench = 'B015_CarpentersBench'
    const session = game(state => {
      state.players[0]!.minorPlayed.push(bench)
      findActionSpaceById(state, 'forest')!.resources.clay = 1
    })
    const forest = pickUse(session, session.takeAction(0, first))
    const collected = choose(session, forest, 'leave:wood:wood')
    expect(collected.state.players[0]!.resources.wood).toBe(3)
    expect(flOptions(collected)).toContainEqual(expect.objectContaining({ sourceCard: bench }))
    const result = confirmTurns(session, choose(session, collected, '__skip__'))
    expect(result.interaction.stateId).toBe('idle')
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 3, clay: 3 })
    expect(findActionSpaceById(result.state, 'forest')!.resources).toMatchObject({ wood: 2, clay: 0 })
  })

  it('leaves two animals on each of two adjacent markets and houses the animals collected', () => {
    const session = game(state => {
      state.round = 10
      const order = state.roundActionOrder
      for (const [id, slot] of [['pig-market', 7], ['cattle-market', 9]] as const) {
        const old = order.indexOf(id)
        order[old] = order[slot]!
        order[slot] = id
      }
      findActionSpaceById(state, 'forest')!.resources.wood = 0
      findActionSpaceById(state, 'clay-pit')!.resources.clay = 0
      findActionSpaceById(state, 'pig-market')!.resources.boar = 4
      findActionSpaceById(state, 'cattle-market')!.resources.cattle = 4
      state.players[0]!.pastures = [0, 1].map(col => ({
        id: `pasture-${col}`, size: 1, tiles: [{ row: 0, col }], stables: 0, animalType: null, animalCount: 0,
      }))
    })
    let response = pickUse(session, session.takeAction(0, 'pig-market'))
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'animal-reorg' } })
    while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'animal-reorg') {
      const { playerIndex, request } = response.interaction
      response = confirmTurns(session, session.resolveChoice(playerIndex, 'confirm', request.zones))
    }
    expect(response.interaction.stateId).toBe('idle')
    expect(findActionSpaceById(response.state, 'pig-market')!.resources.boar).toBe(2)
    expect(findActionSpaceById(response.state, 'cattle-market')!.resources.cattle).toBe(2)
    const owner = response.state.players[0]!
    expect(owner.resources).toMatchObject({ boar: 2, cattle: 2 })
    expect(owner.pastures).toEqual(expect.arrayContaining([
      expect.objectContaining({ animalType: 'boar', animalCount: 2 }),
      expect.objectContaining({ animalType: 'cattle', animalCount: 2 }),
    ]))
  })

  it.each(['forest', 'clay-pit'])('frees both spaces when Basket Chair recalls the person who started on %s', first => {
    const chair = 'C022_BasketChair'
    const session = game(state => {
      const owner = state.players[0]!
      setActiveWorkerCount(owner, 3)
      owner.minorHand = [chair]
      owner.resources.reed = 1
    })
    pickUse(session, session.takeAction(0, first))
    confirmTurns(session, session.takeAction(1, 'grain-seeds'))
    const bought = playImprovement(session, chair, 'meeting-place')
    const recalled = chooseBranch(session, bought)
    expect(getWorkerHeldOnCard(recalled.state.players[0]!, chair)).toBe('1')
    for (const id of ['forest', 'clay-pit']) expect(findActionSpaceById(recalled.state, id)!.takenBy).toEqual([])
    const placement = chooseBranch(session, recalled)
    expect(flOptions(placement).map(option => option.value)).toEqual(expect.arrayContaining(['forest', 'clay-pit']))
    const linked = first === 'forest' ? 'clay-pit' : 'forest'
    const result = confirmTurns(session, choose(session, placement, linked))
    expect(findActionSpaceById(result.state, linked)!.takenBy).toMatchObject([{ playerId: 'p1', workerId: '3' }])
    expect(findActionSpaceById(result.state, first)!.takenBy).toEqual([])
  })

  it('lets the owner choose either eligible neighbor of Clay Pit', () => {
    const session = game(state => { findActionSpaceById(state, 'reed-bank')!.resources.reed = 4 })
    const neighbors = pickUse(session, session.takeAction(0, 'clay-pit'))
    const options = flOptions(neighbors)
    expect(options.map(option => option.labelKey).sort()).toEqual(['actions.forest.name', 'actions.reed-bank.name'].sort())
    const reed = options.find(option => option.labelKey === 'actions.reed-bank.name')!
    const result = confirmTurns(session, choose(session, neighbors, reed.value))
    expect(result.state.players[0]!.resources).toMatchObject({ clay: 2, reed: 2, wood: 0 })
    expect(findActionSpaceById(result.state, 'forest')).toMatchObject({ resources: { wood: 5 }, takenBy: [] })
    expect(result.state.events.filter(event => event.type === 'actionSpace.useStarted')).toMatchObject([
      { spaceId: 'clay-pit', newPlacement: true }, { spaceId: 'reed-bank', newPlacement: false },
    ])
  })

  it('can decline to collect every good on the first space', () => {
    const session = game()
    const result = pickUse(session, session.takeAction(0, 'forest'), false)
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 5, clay: 0 })
    expect(findActionSpaceById(result.state, 'clay-pit')).toMatchObject({ resources: { clay: 4 }, takenBy: [] })
  })

  it.each(['nonadjacent', 'occupied', 'first under two', 'second under two', 'both exactly two', 'not played'])(
    'uses Forest normally when the second space is ineligible (%s)', reason => {
      const session = game(state => {
        const clay = findActionSpaceById(state, 'clay-pit')!
        if (reason === 'nonadjacent') {
          clay.resources.clay = 0
          findActionSpaceById(state, 'reed-bank')!.resources.reed = 5
        }
        if (reason === 'occupied') clay.takenBy.push({ playerId: 'p2', workerId: '1' })
        if (reason === 'first under two') findActionSpaceById(state, 'forest')!.resources.wood = 1
        if (reason === 'second under two') clay.resources.clay = 1
        if (reason === 'both exactly two') {
          findActionSpaceById(state, 'forest')!.resources.wood = 2
          clay.resources.clay = 2
        }
        if (reason === 'not played') state.players[0]!.minorPlayed = []
      })
      const startingWood = findActionSpaceById(session.state, 'forest')!.resources.wood
      const result = confirmTurns(session, session.takeAction(0, 'forest'))
      expect(result.interaction.stateId).toBe('idle')
      expect(result.state.players[0]!.resources.wood).toBe(startingWood)
      expect(findActionSpaceById(result.state, 'clay-pit')?.takenBy.some(ref => ref.playerId === 'p1')).toBe(false)
    },
  )

  it('dispatches before and after use of the second space even when it has exactly two goods', () => {
    const session = game(state => {
      state.players[0]!.minorPlayed.push('A042_ForestLakeHut')
      state.players[1]!.minorPlayed = ['E066_BarnShed']
      findActionSpaceById(state, 'forest')!.resources.wood = 2
    })
    const food = session.state.players[0]!.resources.food
    const result = pickUse(session, session.takeAction(0, 'clay-pit'))
    expect(result.interaction.stateId).toBe('idle')
    expect(result.state.players[0]!.resources).toMatchObject({ clay: 2, wood: 0, food: food + 1 })
    expect(findActionSpaceById(result.state, 'forest')!.resources.wood).toBe(2)
    expect(result.state.players[1]!.resources.grain).toBe(1)
  })

  it('uses the same second person on both spaces for Rubenesque Woman', () => {
    const session = game(state => { state.players[0]!.occupationPlayed = ['CFL043_RubenesqueWoman'] })
    confirmTurns(session, session.takeAction(0, 'day-laborer'))
    confirmTurns(session, session.takeAction(1, 'grain-seeds'))
    const result = pickUse(session, session.takeAction(0, 'forest'))
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 4, clay: 3 })
  })

  it('keeps Cowboy from treating the person’s own linked occupancy as another person', () => {
    const session = game(state => {
      state.round = 4
      const oldSlot = state.roundActionOrder.indexOf('sheep-market')
      state.roundActionOrder[oldSlot] = state.roundActionOrder[0]!
      state.roundActionOrder[0] = 'sheep-market'
      state.players[0]!.occupationPlayed = ['CWM013_Cowboy']
      findActionSpaceById(state, 'clay-pit')!.resources.clay = 0
      findActionSpaceById(state, 'sheep-market')!.resources.sheep = 2
    })
    const result = pickUse(session, session.takeAction(0, 'forest'))
    expect(result.interaction.stateId).toBe('idle')
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 3, sheep: 0 })
    expect(findActionSpaceById(result.state, 'sheep-market')!.resources.sheep).toBe(2)
  })

  it('respects the Cart restriction for the person using the second space', () => {
    const session = game(state => {
      state.players[1]!.minorPlayed = ['CFL012_Cart']
      findActionSpaceById(state, 'clay-pit')!.resources.clay = 5
    })
    const result = confirmTurns(session, session.takeAction(0, 'forest'))
    expect(result.interaction.stateId).toBe('idle')
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 5, clay: 0 })
    expect(findActionSpaceById(result.state, 'clay-pit')!.takenBy).toEqual([])
  })

  it.each(['grove-56', 'riverbank-forest-56'])('retains Riverbank Forest’s fixed reed when starting on %s', first => {
    const session = game(state => {
      for (const id of ['grove-56', 'riverbank-forest-56']) findActionSpaceById(state, id)!.resources.wood = 3
    }, 5)
    const result = pickUse(session, session.takeAction(0, first))
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 2, reed: 1 })
    for (const id of ['grove-56', 'riverbank-forest-56']) expect(findActionSpaceById(result.state, id)!.resources.wood).toBe(2)
  })

  it('costs two wood when played from hand', () => {
    const session = game(state => {
      Object.assign(state.players[0]!, { minorHand: [CARD_ID], minorPlayed: [] })
      state.players[0]!.resources.wood = 2
    })
    const result = confirmTurns(session, playImprovement(session, CARD_ID, 'meeting-place'))
    expect(result.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(result.state.players[0]!.resources.wood).toBe(0)
    expect(result.scores[0]!.categories.find(row => row.key === 'cardBonusVp')?.score ?? 0).toBe(0)
  })
})
