import { isDeepStrictEqual } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import type { FarmTilePosition, GameState, PlayerState, Resource } from '../../shared/contract/types'
import { getFarmyardTilePositions, positionKey } from '../../shared/domain/farm'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { createWorkSession, forkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { assertRejectedUnchanged, getChoiceOptions } from './_helpers/session-assertions'

const moor: InitialStateOptions = { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true }
const KETTLE = 'B032_Kettle'
const WHISKY = 'D106_WhiskyDistiller'
const WHISKY_ANYTIME_ID = 'D106-whisky-distiller-anytime'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const openExchange = (grain: number) => {
  const session = createWorkSession({ seed: 42, configure: state => {
    state.currentPlayerIndex = 0
    state.round = 1
    const player = state.players[0]!
    player.minorPlayed = [KETTLE]
    player.occupationPlayed = [WHISKY]
    Object.assign(player.resources, { grain, food: 0 })
  } })
  sessions.push(session)
  expect(session.takeAction(0, 'farmland').ok).toBe(true)
  const menu = session.takeAnytimeAction(0, 'exchange')
  expect(menu.ok).toBe(true)
  expect(getChoiceOptions(menu).find(option => option.sourceCard === KETTLE)?.value).toBe(`trade:0:${grain}`)
  return session
}

describe('#2218 exchange after a nested anytime action', () => {
  it('disables the recipe and rejects the old batch when D106 spends the last grain', () => {
    const session = openExchange(1)
    const nested = session.takeAnytimeAction(0, WHISKY_ANYTIME_ID)
    expect(nested.ok).toBe(true)
    expect(nested.state.players[0]!.resources.grain).toBe(0)
    expect(getChoiceOptions(nested).find(option => option.sourceCard === KETTLE)).toMatchObject({
      value: 'trade:0:1', disabled: true, disabledReasonKey: 'ui.interactionTriggerUnavailable',
    })
    assertRejectedUnchanged(session, () => session.resolveChoice(0, 'bulk:0=1'))
    expect(session.resolveChoice(0, 'cancel').ok).toBe(true)
  })

  it('changes the maximum on the same recipe when one grain remains', () => {
    const session = openExchange(2)
    const nested = session.takeAnytimeAction(0, WHISKY_ANYTIME_ID)
    expect(nested.ok).toBe(true)
    const recipes = getChoiceOptions(nested).filter(option => option.sourceCard === KETTLE)
    expect(recipes.map(option => option.value)).toEqual(['trade:0:1'])
    const result = session.resolveChoice(0, 'bulk:0=1')
    expect(result.ok).toBe(true)
    expect(result.state.players[0]!.resources).toMatchObject({ grain: 0, food: 3 })
  })
})

describe('farm prompts after an anytime action', () => {
  const DOCKWORKER = 'H125_Dockworker'
  const PERMACULTURIST = 'CWM040_Permaculturist'
  const freed = { row: 0, col: 4 }

  const game = (configure: (state: GameState, player: PlayerState) => void, options?: InitialStateOptions) => {
    const session = createWorkSession({ options, configure: state => configure(state, state.players[0]!) })
    sessions.push(session)
    return session
  }
  const request = (response: SessionResponse) => {
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId !== 'wait') throw new Error('expected a request')
    return response.interaction.request
  }
  const farm = (response: SessionResponse) => {
    const open = request(response)
    if (open.kind !== 'farm-select') throw new Error('expected a farm prompt')
    return open.farm
  }
  const positions = (response: SessionResponse) => {
    const open = request(response)
    if (open.kind !== 'selection' || open.selection.kind !== 'farm-position') throw new Error('expected a farm selection')
    return open.selection.selectablePositions.map(positionKey)
  }
  const trade = (session: GameSession, label: string, times: number) => {
    const recipe = getChoiceOptions(session.takeAnytimeAction(0, 'exchange')).find(option => option.labelKey === label)
    const amounts = session.resolveChoice(0, recipe!.value.replace(/^trade:(\d+):\d+$/, `bulk:$1=${times}`))
    expect(amounts.ok, amounts.error).toBe(true)
    return session.getState()
  }
  const growGrain = (player: PlayerState) => {
    player.occupationPlayed = [PERMACULTURIST]
    player.farmyardSpaceStates = [{
      spaceKey: positionKey(freed), sourceCardId: PERMACULTURIST, kind: 'non-field-crop-space',
      crop: { kind: 'grain', remaining: 2 }, blocksPlacement: true,
    }]
  }
  const removeGrain = (session: GameSession) => {
    expect(session.takeAnytimeAction(0, `${PERMACULTURIST}-discard`).ok).toBe(true)
    return session.commitSelectionChoice(0, { positions: [freed] })
  }
  const reload = (session: GameSession) => {
    const fork = forkSession(session)
    sessions.push(fork)
    return fork
  }

  it('builds as many stables as the traded wood pays for', () => {
    const session = game((_state, player) => {
      player.occupationPlayed = [DOCKWORKER]
      Object.assign(player.resources, { wood: 2, clay: 4, reed: 0 })
    })
    expect(farm(session.takeAction(0, 'farm-expansion'))).toMatchObject({ farmType: 'stable', maxSelections: 1 })
    expect(farm(trade(session, 'clay → 1 wood', 2))).toMatchObject({ farmType: 'stable', maxSelections: 2 })
    expect(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 3 }, freed] }).ok).toBe(true)
    expect(session.state.players[0]!.resources.wood).toBe(0)
  })

  it('sows only the crops that are in the supply after a trade', () => {
    const fields: FarmTilePosition[] = [{ row: 0, col: 3 }, freed]
    const session = game((state, player) => {
      revealRoundSpaces(state, 'grain-utilization')
      player.occupationPlayed = [DOCKWORKER]
      player.fields = fields.map(tile => ({ ...tile, stacks: [] }))
      Object.assign(player.resources, { vegetable: 1, grain: 0, wood: 3 })
    })
    const crops = (response: SessionResponse) => {
      const open = farm(response)
      if (open.farmType !== 'sow') throw new Error('expected a sow prompt')
      return open.selectableFields.map(({ allowedCrops }) => [...allowedCrops].sort())
    }
    expect(crops(session.takeAction(0, 'grain-utilization'))).toEqual([['vegetable'], ['vegetable']])
    expect(crops(trade(session, 'wood → 1 grain', 1))).toEqual([['grain', 'vegetable'], ['grain', 'vegetable']])
    expect(crops(trade(session, 'vegetable → 1 food', 1))).toEqual([['grain'], ['grain']])
    expect(session.commitSelectionChoice(0, { crops: [{ ...freed, crop: 'grain' }] }).ok).toBe(true)
  })

  it('plows a space whose crop was removed', () => {
    const session = game((_state, player) => growGrain(player))
    const tiles = (response: SessionResponse) => {
      const open = farm(response)
      if (open.farmType !== 'plow') throw new Error('expected a plow prompt')
      return open.selectableTiles
    }
    expect(tiles(session.takeAction(0, 'farmland'))).not.toContainEqual(freed)
    expect(tiles(removeGrain(session))).toContainEqual(freed)
    expect(session.commitSelectionChoice(0, { tile: freed }).ok).toBe(true)
    expect(session.state.players[0]!.fields).toHaveLength(1)
  })

  it.each([
    ['G012_EelFarm', 'fishing', undefined],
    ['CWM064_Bonre', 'meeting-place', undefined],
    ['M064_FamilyBurialPlot', 'meeting-place', moor],
    ['M066_LandParcel', 'meeting-place', moor],
  ] as const)('%s can use a space whose crop was removed', (card, spaceId, options) => {
    const session = game((state, player) => {
      growGrain(player)
      if (player.farmTerrain) player.farmTerrain = []
      player.houseType = 'stone'
      Object.assign(player.resources, { wood: 5, clay: 5, reed: 5, stone: 5, food: 5 })
      if (card === 'G012_EelFarm') player.minorPlayed = [card]
      else player.minorHand = [card, '__test_placeholder__']
      state.actionSpaces.find(({ id }) => id === 'fishing')!.resources.food = 2
    }, options)
    let opened = session.takeAction(0, spaceId)
    for (let step = 0; step < 4 && request(opened).kind === 'choice'; step += 1) {
      opened = session.resolveChoice(0, getChoiceOptions(opened).find(({ value }) => value !== '__skip__')!.value)
    }
    expect(positions(opened)).not.toContain(positionKey(freed))
    expect(positions(removeGrain(session))).toContain(positionKey(freed))
    const placed = session.commitSelectionChoice(0, { positions: [freed] })
    expect(placed.ok, placed.error).toBe(true)
  })

  describe.each(['M064_FamilyBurialPlot', 'M042_DeepPlow'])('%s', card => {
    const WELL = 'CWM062_BackyardWell'
    const offer = (configure: (player: PlayerState) => void) => {
      const session = game((_state, player) => {
        player.farmTerrain = []
        player.houseType = 'stone'
        player.minorPlayed = [KETTLE, WELL]
        player.minorHand = [card, '__test_placeholder__']
        Object.assign(player.resources, { wood: 5, stone: 5 })
        configure(player)
      }, moor)
      expect(session.takeAction(0, 'meeting-place').ok).toBe(true)
      const menu = session.resolveChoice(0, 'action-improvement-1')
      const [accept, decline] = getChoiceOptions(menu)
      expect(decline!.value).toBe('__skip__')
      return { session, accept: accept!.value }
    }
    const useAllButOne = (player: PlayerState) => {
      const kept = [...player.roomTiles, { row: 0, col: 0 }].map(positionKey)
      player.fields = getFarmyardTilePositions(player)
        .filter(tile => !kept.includes(positionKey(tile))).map(tile => ({ ...tile, stacks: [] }))
    }

    it('offers a space whose crop was removed before the player accepts', () => {
      const { session, accept } = offer(growGrain)
      removeGrain(session)
      const restored = reload(session)
      expect(positions(restored.resolveChoice(0, accept))).toContain(positionKey(freed))
      const placed = restored.commitSelectionChoice(0, { positions: [freed] })
      expect(placed.ok, placed.error).toBe(true)
    })

    it('asks for no space when the last one is used before the player accepts', () => {
      const { session, accept } = offer(useAllButOne)
      expect(session.takeAnytimeAction(0, `${WELL}-build`).ok).toBe(true)
      const restored = reload(session)
      expect(getChoiceOptions(restored.resolveChoice(0, accept)).map(({ value }) => value)).toEqual(['continue'])
      expect(request(restored.resolveChoice(0, 'continue')).kind).toBe('engine-blocked')
      expect(restored.undoStep(0).ok).toBe(true)
      expect(restored.undoStep(0).ok).toBe(true)
      expect(restored.resolveChoice(0, '__skip__').ok).toBe(true)
    })

    it('stops when the last space is used after the player accepts', () => {
      const { session, accept } = offer(useAllButOne)
      expect(positions(session.resolveChoice(0, accept))).toEqual(['0-0'])
      expect(request(session.takeAnytimeAction(0, `${WELL}-build`)).kind).toBe('engine-blocked')
      const restored = reload(session)
      expect(request(restored.getState()).kind).toBe('engine-blocked')
      expect(positions(restored.undoStep(0))).toEqual(['0-0'])
      expect(restored.commitSelectionChoice(0, { positions: [{ row: 0, col: 0 }] }).ok).toBe(true)
    })
  })

  describe('choice menus', () => {
    const open = (response: SessionResponse) => {
      expect(response.ok, response.error).toBe(true)
      return getChoiceOptions(response).filter(({ disabled }) => !disabled)
    }
    const values = (response: SessionResponse) => open(response).map(({ value }) => value)
    const costs = (response: SessionResponse) => open(response).map(({ effectPreview }) =>
      Object.fromEntries(Object.entries(effectPreview?.resourcesPaid ?? {}).filter(([, amount]) => amount)))
    const goods = (player: PlayerState, stock: Partial<Resource>) =>
      Object.assign(player.resources, { wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0, food: 0 }, stock)

    it('offers an occupation once a trade meets its prerequisite', () => {
      const session = game((_state, player) => {
        player.occupationHand = ['A110_Roughcaster', 'A114_SeasonalWorker', 'H100_ChoirBoy']
        goods(player, { wood: 3, grain: 1 })
      })
      expect(values(session.takeAction(0, 'lessons'))).toEqual(['A110_Roughcaster', 'A114_SeasonalWorker'])
      assertRejectedUnchanged(session, () => session.resolveChoice(0, 'H100_ChoirBoy'))
      expect(values(trade(session, 'grain → 1 food', 1))).toEqual(['A110_Roughcaster', 'A114_SeasonalWorker', 'H100_ChoirBoy'])
      const restored = reload(session)
      expect(restored.resolveChoice(0, 'H100_ChoirBoy').ok).toBe(true)
      expect(restored.state.players[0]!.occupationPlayed).toContain('H100_ChoirBoy')
    })

    it('keeps the fee of the Lessons space that a jump reaches', () => {
      const session = game((_state, player) => {
        player.occupationPlayed = ['B152_JuniorArtist', DOCKWORKER]
        player.occupationHand = ['A110_Roughcaster', 'A114_SeasonalWorker']
        goods(player, { grain: 1, food: 1 })
      }, { playerCount: 4 })
      session.resolveChoice(0, values(session.takeAction(0, 'day-laborer')).find(value => value !== '__skip__')!)
      const lessons = open(session.getState()).find(({ effectPreview }) => effectPreview?.spaceId === 'lessons-4')
      expect(costs(session.resolveChoice(0, lessons!.value))).toEqual([{ food: 2 }, { food: 2 }])
      expect(costs(trade(session, 'grain → 1 food', 1))).toEqual([{ food: 2 }, { food: 2 }])
      expect(session.resolveChoice(0, 'A114_SeasonalWorker').state.players[0]!.resources.food).toBe(1)
    })

    describe('payment', () => {
      const buy = (stock: Partial<Resource>) => {
        const session = game((_state, player) => {
          player.occupationPlayed = [DOCKWORKER]
          player.minorHand = ['B065_GrainDepot', 'A016_RammedClay']
          goods(player, stock)
        })
        session.takeAction(0, 'meeting-place')
        session.resolveChoice(0, 'action-improvement-1')
        return { session, menu: session.resolveChoice(0, 'B065_GrainDepot') }
      }
      const pay = (session: GameSession, cost: Partial<Resource>) => {
        const index = costs(session.getState()).findIndex(paid => isDeepStrictEqual(paid, cost))
        const paid = session.resolveChoice(0, values(session.getState())[index]!)
        expect(paid.ok, paid.error).toBe(true)
        return paid.state
      }

      it('offers the traded stone for a card', () => {
        const { session, menu } = buy({ wood: 2, clay: 2, stone: 1 })
        expect(costs(menu)).toEqual([{ wood: 2 }, { clay: 2 }])
        expect(costs(trade(session, 'clay → 1 stone', 1))).toEqual([{ wood: 2 }, { stone: 2 }])
        const { players, futureMeeples } = pay(reload(session), { stone: 2 })
        expect(players[0]!.resources).toMatchObject({ wood: 2, clay: 0, stone: 0 })
        expect(futureMeeples.filter(({ cardId }) => cardId === 'B065_GrainDepot')).toHaveLength(4)
      })

      it('stays open for another trade or an undo when nothing is payable', () => {
        const { session, menu } = buy({ clay: 2, stone: 2 })
        const offered = values(menu)
        expect(offered).toHaveLength(2)
        expect(costs(trade(session, 'clay → 1 wood', 1))).toEqual([{ stone: 2 }])
        expect(costs(trade(session, 'stone → 1 wood', 1))).toEqual([{ wood: 2 }])
        const stuck = buy({ clay: 2, stone: 2 }).session
        trade(stuck, 'clay → 1 wood', 1)
        expect(values(trade(stuck, 'stone → 1 grain', 1))).toEqual([])
        for (const value of offered) assertRejectedUnchanged(stuck, () => stuck.resolveChoice(0, value))
        expect(stuck.undoStep(0).ok).toBe(true)
        expect(costs(stuck.undoStep(0))).toEqual([{ stone: 2 }])
      })

      it('leaves the last payment for a room to the player', () => {
        const session = game((_state, player) => {
          player.houseType = 'clay'
          player.occupationPlayed = [DOCKWORKER, 'A123_FrameBuilder']
          goods(player, { wood: 1, clay: 5, reed: 4 })
        })
        expect(farm(session.takeAction(0, 'farm-expansion')).farmType).toBe('room')
        const menu = session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] })
        expect(costs(menu)).toEqual([{ wood: 1, clay: 3, reed: 2 }, { clay: 5, reed: 2 }])
        const traded = trade(session, 'clay → 1 stone', 1)
        expect(costs(traded)).toEqual([{ wood: 1, clay: 3, reed: 2 }])
        expect(traded.state.players[0]!.rooms).toBe(2)
        expect(pay(reload(session), { wood: 1, clay: 3, reed: 2 }).players[0]!.rooms).toBe(3)
      })

      it('offers the traded clay for fences', () => {
        const session = game((state, player) => {
          revealRoundSpaces(state, 'fencing')
          player.minorPlayed = ['A016_RammedClay']
          player.occupationPlayed = [DOCKWORKER]
          goods(player, { wood: 4, clay: 1, reed: 2 })
        })
        expect(session.takeAction(0, 'fencing').ok).toBe(true)
        const menu = session.commitSelectionChoice(0, { edges: ['H-0-4', 'H-1-4', 'V-0-4', 'V-0-5'], palisadeEdges: [] })
        expect(costs(menu)).toEqual([{ wood: 4 }, { wood: 3, clay: 1 }])
        expect(costs(trade(session, 'reed → 1 clay', 1))).toEqual([{ wood: 4 }, { wood: 3, clay: 1 }, { wood: 2, clay: 2 }])
        const { players } = pay(reload(session), { wood: 2, clay: 2 })
        expect(players[0]!.resources).toMatchObject({ wood: 2, clay: 0, reed: 0 })
        expect(players[0]!.pastures).toHaveLength(1)
      })

      it('offers the traded stone for a stable', () => {
        const session = game((_state, player) => {
          player.minorPlayed = ['C056_FeedFence']
          player.occupationPlayed = [DOCKWORKER, 'F116_Stonepiler']
          goods(player, { wood: 2, clay: 1, reed: 2 })
        })
        expect(farm(session.takeAction(0, 'farm-expansion')).farmType).toBe('stable')
        const menu = session.commitSelectionChoice(0, { stables: [freed] })
        expect(costs(menu)).toEqual([{ clay: 1 }, { wood: 2 }])
        expect(costs(trade(session, 'reed → 1 stone', 1))).toEqual([{ clay: 1 }, { wood: 2 }, { stone: 1 }])
        const { players } = pay(reload(session), { stone: 1 })
        expect(players[0]!.resources).toMatchObject({ wood: 2, clay: 1, reed: 0, stone: 0 })
        expect(players[0]!.stableTiles).toHaveLength(1)
      })
    })

    it.each([
      [['Major_Fireplace1'], 'count-Major_Fireplace1-3'],
      [['Major_Fireplace1', 'Major_ClayOven'], 'bulk:Major_Fireplace1=2,Major_ClayOven=1'],
    ])('bakes the grain bought at an open menu with %j', (improvements, choice) => {
      const session = game((state, player) => {
        revealRoundSpaces(state, 'grain-utilization')
        player.improvements = improvements
        player.occupationPlayed = ['A102_Grocer']
        player.cardStates.A102_Grocer = { stack: ['vegetable', 'grain'] }
        goods(player, { grain: 2, food: 1 })
      })
      const limits = (response: SessionResponse) => open(response).map(({ value, quantityLimit }) => quantityLimit ?? value)
      const opened = limits(session.takeAction(0, 'grain-utilization'))
      expect(opened).toEqual(improvements.length > 1 ? [2, 1] : ['count-Major_Fireplace1-1', 'count-Major_Fireplace1-2'])
      expect(limits(session.takeAnytimeAction(0, 'A102-grocer-anytime')))
        .toEqual(improvements.length > 1 ? [3, 1] : [...opened, 'count-Major_Fireplace1-3'])
      const baked = reload(session).resolveChoice(0, choice)
      expect(baked.ok, baked.error).toBe(true)
      expect(baked.state.players[0]!.resources.grain).toBe(0)
    })
  })
})
