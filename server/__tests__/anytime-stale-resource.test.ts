import { isDeepStrictEqual } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import type { FarmTilePosition, GameState, PlayerState, Resource } from '../../shared/contract/types'
import { getFarmyardTilePositions, positionKey } from '../../shared/domain/farm'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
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

  describe('a plow prompt', () => {
    const tiles = (response: SessionResponse) => {
      const open = farm(response)
      if (open.farmType !== 'plow') throw new Error('expected a plow prompt')
      return open.selectableTiles
    }

    it('offers a space whose crop was removed', () => {
      const session = game((_state, player) => growGrain(player))
      expect(tiles(session.takeAction(0, 'farmland'))).not.toContainEqual(freed)
      expect(tiles(removeGrain(session))).toContainEqual(freed)
      expect(session.commitSelectionChoice(0, { tile: freed }).ok).toBe(true)
      expect(session.state.players[0]!.fields).toHaveLength(1)
    })

    it('offers no space while the winter price cannot be paid', () => {
      const session = game((state, player) => {
        state.throughTheSeasons = { startSeason: 'winter', currentSeason: 'winter' }
        state.round = 6
        player.occupationPlayed = ['A102_Grocer', DOCKWORKER]
        player.cardStates.A102_Grocer = { stack: ['vegetable', 'grain'] }
        Object.assign(player.resources, { clay: 2, grain: 0, food: 1 })
      }, { enableThroughTheSeasons: true })
      const offered = tiles(session.takeAction(0, 'farmland'))
      expect(offered.length).toBeGreaterThan(0)
      expect(tiles(trade(session, 'clay → 1 grain', 1))).toEqual(offered)
      expect(tiles(session.takeAnytimeAction(0, 'A102-grocer-anytime'))).toEqual([])
      const restored = reload(session)
      assertRejectedUnchanged(restored, () => restored.commitSelectionChoice(0, { tile: offered[0]! }))
      expect(tiles(trade(restored, 'grain → 1 food', 1))).toEqual(offered)
      expect(restored.commitSelectionChoice(0, { tile: offered[0]! }).ok).toBe(true)
      expect(restored.state.players[0]!).toMatchObject({ fields: { length: 1 }, resources: { grain: 1, food: 0 } })
    })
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

  const WELL = 'CWM062_BackyardWell'

  describe.each(['M064_FamilyBurialPlot', 'M042_DeepPlow'])('%s', card => {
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

    describe('CFL047_FarmLawyer', () => {
      const LAWYER = 'CFL047_FarmLawyer'
      const poor = (played: string[], stock: Partial<Resource>) => game((state, player) => {
        state.players.slice(1).forEach((other, index) => { other.resources.food = [1, 3, 4][index]! })
        player.occupationPlayed = played
        player.occupationHand = [LAWYER]
        player.cardStates.A102_Grocer = { stack: ['vegetable', 'grain'] }
        goods(player, stock)
      }, { playerCount: 4 })
      const gains = (response: SessionResponse) => open(response).map(({ descriptionPreview }) => {
        const effect = descriptionPreview?.kind === 'action' ? descriptionPreview.effectPreview : undefined
        return effect?.kind === 'resourceExchange' ? effect.resourcesGained?.food : undefined
      })

      it('offers only players who still have more food', () => {
        const session = poor([DOCKWORKER], { clay: 2, food: 1 })
        const [poorest, target] = values(session.takeAction(0, 'lessons'))
        expect(gains(session.getState())).toEqual([1, 3, 4])
        expect(gains(trade(session, 'clay → 1 grain', 1))).toEqual([1, 3, 4])
        expect(gains(trade(session, 'grain → 1 food', 1))).toEqual([2, 3])
        const restored = reload(session)
        assertRejectedUnchanged(restored, () => restored.resolveChoice(0, poorest!))
        const { players } = restored.resolveChoice(0, target!).state
        expect(players[0]!.resources.food).toBe(3)
        expect(players[2]!.occupationHand).toContain(LAWYER)
      })

      it('offers a player who has more food once some is spent', () => {
        const session = poor(['A102_Grocer'], { food: 2 })
        expect(gains(session.takeAction(0, 'lessons'))).toEqual([2, 3])
        expect(gains(session.takeAnytimeAction(0, 'A102-grocer-anytime')).sort()).toEqual([1, 3, 4])
        const poorest = open(session.getState()).find((_, index, options) => gains(session.getState())[index] === 1 && options[index])!
        const { players } = session.resolveChoice(0, poorest.value).state
        expect(players[0]!.resources.food).toBe(1)
        expect(players[1]!.occupationHand).toContain(LAWYER)
      })
    })

    it('schedules no stable for CWM045_StableDeliveryman after the last one is built', () => {
      const session = game((_state, player) => {
        player.occupationPlayed = ['C094_StableCleaner']
        player.occupationHand = ['CWM045_StableDeliveryman']
        player.stableTiles = [0, 1, 2].map(col => ({ row: 0, col }))
        goods(player, { wood: 1, food: 2 })
      })
      expect(values(session.takeAction(0, 'lessons'))).toEqual(['stable:4', 'stable:6', 'stable:8', 'stable:10', 'stable:stop'])
      expect(session.takeAnytimeAction(0, 'C94-stable-cleaner-anytime').ok).toBe(true)
      expect(values(session.commitSelectionChoice(0, { stables: [freed] }))).toEqual(['stable:stop'])
      assertRejectedUnchanged(session, () => session.resolveChoice(0, 'stable:4'))
      expect(session.resolveChoice(0, 'stable:stop').state.futureMeeples).toEqual([])
    })

    it('offers CWM074_Donkey the pastures that were fenced meanwhile', () => {
      const edges = ['H-0-3', 'H-0-4', 'H-1-3', 'H-1-4', 'V-0-3', 'V-0-5', 'H-2-4', 'V-2-4', 'V-2-5', 'H-3-4']
      const session = game((_state, player) => {
        player.occupationPlayed = ['A170_Hayward']
        player.minorHand = ['CWM074_Donkey']
        player.fenceSegments = edges.map(edge => ({ edge, type: 'fence' }))
        player.pastures = [[{ row: 0, col: 3 }, freed], [{ row: 2, col: 4 }]]
          .map((tiles, index) => ({ id: `pasture-${index + 1}`, tiles, animalType: null, animalCount: 0 }))
        goods(player, { wood: 1 })
      })
      session.takeAction(0, 'meeting-place')
      expect(values(session.resolveChoice(0, 'action-improvement-1'))).toEqual(['pasture-1', 'pasture-2'])
      expect(session.takeAnytimeAction(0, 'A170-hayward-anytime-fence').ok).toBe(true)
      expect(values(session.commitSelectionChoice(0, { edges: ['V-0-4'], palisadeEdges: [] }))).toEqual(['pasture-1', 'pasture-2', 'pasture-3'])
      expect(session.resolveChoice(0, 'pasture-3').state.players[0]!.cardStates.CWM074_Donkey?.extraData?.pastureTile).toBe('2-4')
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

    describe('a target that changes before it is paid for', () => {
      const well = { row: 0, col: 0 }
      const returned = (response: SessionResponse) => open(response).map(({ effectPreview }) => effectPreview?.cardUsed)
      const undoTo = (session: GameSession, steps: number) => {
        for (let step = 1; step < steps; step += 1) expect(session.undoStep(0).ok).toBe(true)
        return session.undoStep(0)
      }
      const rejectAll = (session: GameSession, offered: string[]) => {
        expect(offered.length).toBeGreaterThan(1)
        expect(values(session.getState())).toEqual([])
        for (const value of offered) assertRejectedUnchanged(session, () => session.resolveChoice(0, value))
      }

      describe('an improvement paid for with a returned improvement', () => {
        const buyWell = () => {
          const session = game((state, player) => {
            state.round = 8
            for (const id of ['Major_Fireplace1', 'Major_ClayOven']) {
              player.improvements.push(id)
              takeMajorImprovementFromSupply(state, id)
            }
            player.minorPlayed = ['G027_Negotiation', 'E027_PiggyBank']
            player.cardStates.E027_PiggyBank = { counters: { food: 6 } }
            player.occupationPlayed = [DOCKWORKER]
            goods(player, { wood: 1, stone: 2, reed: 2 })
          })
          session.takeAction(0, 'major-improvement')
          expect(returned(session.resolveChoice(0, 'Major_Well'))).toEqual(['Major_ClayOven', 'Major_Fireplace1'])
          return session
        }
        const buildFree = (session: GameSession, id: string) => {
          expect(session.takeAnytimeAction(0, 'E27-piggy-bank-anytime').ok).toBe(true)
          return session.resolveChoice(0, id)
        }
        const wellFood = ({ futureMeeples }: GameState) => futureMeeples.filter(({ cardId }) => cardId === 'Major_Well').length

        it('is not built a second time', () => {
          const session = buyWell()
          const offered = values(session.getState())
          buildFree(session, 'Major_Well')
          rejectAll(session, offered)
          trade(session, 'reed → 1 stone', 1)
          const restored = reload(session)
          rejectAll(restored, offered)
          expect(restored.state.players[0]!.improvements).toEqual(['Major_Fireplace1', 'Major_ClayOven', 'Major_Well'])
          expect(wellFood(restored.state)).toBe(5)
          expect(values(undoTo(restored, 4))).toEqual(offered)
        })

        it('can be paid for with one that was built meanwhile', () => {
          const session = buyWell()
          expect(returned(buildFree(session, 'Major_Joinery'))).toEqual(['Major_ClayOven', 'Major_Fireplace1', 'Major_Joinery'])
          const restored = reload(session)
          const paid = restored.resolveChoice(0, values(restored.getState())[2]!)
          expect(paid.ok, paid.error).toBe(true)
          expect(paid.state.players[0]!.improvements).toEqual(['Major_Fireplace1', 'Major_ClayOven', 'Major_Well'])
          expect(paid.state.players[0]!.resources).toMatchObject({ wood: 1, stone: 2, reed: 2 })
          expect(wellFood(paid.state)).toBe(5)
        })
      })

      it('does not close the bake menu of an improvement that was just built', () => {
        const session = game((state, player) => {
          state.round = 8
          player.improvements.push('Major_Fireplace1')
          takeMajorImprovementFromSupply(state, 'Major_Fireplace1')
          player.occupationPlayed = ['A102_Grocer']
          player.cardStates.A102_Grocer = { stack: ['vegetable', 'wood'] }
          goods(player, { clay: 3, stone: 1, grain: 1, food: 1 })
        })
        session.takeAction(0, 'major-improvement')
        const [accept] = values(session.resolveChoice(0, 'Major_ClayOven'))
        const menu = ['Major_Fireplace1', 'Major_ClayOven']
        expect(values(session.resolveChoice(0, accept!))).toEqual(menu)
        expect(session.state.players[0]!.improvements).toEqual(menu)
        expect(values(session.takeAnytimeAction(0, 'A102-grocer-anytime'))).toEqual(menu)
        expect(session.resolveChoice(0, 'Major_ClayOven').state.players[0]!.resources).toMatchObject({ wood: 1, grain: 0, food: 5 })
      })

      it('keeps an occupation in hand while its prerequisite is not met', () => {
        const session = game((_state, player) => {
          player.occupationPlayed = [DOCKWORKER, 'A102_Grocer']
          player.occupationHand = ['H100_ChoirBoy', '__test_placeholder__']
          player.minorPlayed = ['A028_ForestSchool']
          player.cardStates.A102_Grocer = { stack: ['vegetable', 'wood'] }
          goods(player, { wood: 2, grain: 1, food: 1 })
        })
        const offered = values(session.takeAction(0, 'lessons'))
        expect(costs(session.getState())).toEqual([{ food: 1 }, { wood: 1 }])
        expect(session.takeAnytimeAction(0, 'A102-grocer-anytime').ok).toBe(true)
        rejectAll(reload(session), offered)
        expect(costs(trade(session, 'grain → 1 food', 1))).toEqual([{ food: 1 }, { wood: 1 }])
        const played = reload(session).resolveChoice(0, offered[1]!)
        expect(played.ok, played.error).toBe(true)
        expect(played.state.players[0]!.occupationPlayed).toContain('H100_ChoirBoy')
      })

      describe('a renovation', () => {
        const renovate = (configure: (player: PlayerState) => void) => {
          const session = game((state, player) => {
            state.round = 10
            revealRoundSpaces(state, 'house-redevelopment')
            configure(player)
          })
          expect(session.takeAction(0, 'house-redevelopment').ok).toBe(true)
          return session
        }
        const renovations = ({ events }: GameState) => events?.flatMap(event => event.type === 'farm.renovated' ? [event] : [])

        it('is not paid for once the house has that material', () => {
          const session = renovate(player => {
            player.occupationPlayed = ['A123_FrameBuilder']
            player.minorPlayed = ['H013_BuildersTrowel']
            goods(player, { wood: 2, clay: 4, reed: 2 })
          })
          const offered = values(session.getState())
          expect(costs(session.getState())).toEqual([{ wood: 1, reed: 1 }, { clay: 2, reed: 1 }])
          const inner = session.takeAnytimeAction(0, 'H013-builders-trowel-renovate')
          session.resolveChoice(0, values(inner)[0]!)
          rejectAll(reload(session), offered)
          expect(renovations(session.state)).toHaveLength(1)
          expect(values(undoTo(session, 2))).toEqual(offered)
        })

        it('is priced for a room that was added meanwhile', () => {
          const session = renovate(player => {
            player.occupationPlayed = ['A123_FrameBuilder', 'D087_MasterBuilder']
            player.roomTiles.push({ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 1 })
            player.rooms = 5
            goods(player, { wood: 1, clay: 6, reed: 1 })
          })
          expect(costs(session.getState())).toEqual([{ wood: 1, clay: 3, reed: 1 }, { clay: 5, reed: 1 }])
          expect(farm(session.takeAnytimeAction(0, 'D87-master-builder-anytime')).farmType).toBe('room')
          expect(costs(session.commitSelectionChoice(0, { rooms: [{ row: 2, col: 1 }] })))
            .toEqual([{ wood: 1, clay: 4, reed: 1 }, { clay: 6, reed: 1 }])
          const restored = reload(session)
          const paid = restored.resolveChoice(0, values(restored.getState())[1]!)
          expect(paid.ok, paid.error).toBe(true)
          expect(paid.state.players[0]!).toMatchObject({ houseType: 'clay', rooms: 6, resources: { wood: 1, clay: 0, reed: 0 } })
          expect(renovations(paid.state)).toMatchObject([{ from: 'wood', to: 'clay', rooms: { length: 6 } }])
        })

        it('offers only the materials that can still be paid for', () => {
          const session = renovate(player => {
            player.occupationPlayed = ['A087_Conservator', DOCKWORKER]
            goods(player, { clay: 2, stone: 2, reed: 1 })
          })
          expect(values(session.getState())).toEqual(['clay', 'stone'])
          expect(values(trade(session, 'clay → 1 stone', 1))).toEqual(['stone'])
          const restored = reload(session)
          assertRejectedUnchanged(restored, () => restored.resolveChoice(0, 'clay'))
          expect(restored.resolveChoice(0, 'stone').state.players[0]!).toMatchObject({ houseType: 'stone', resources: { stone: 1, reed: 0 } })
          expect(values(trade(session, 'stone → 1 clay', 1))).toEqual([])
          rejectAll(session, ['clay', 'stone'])
          expect(values(undoTo(session, 2))).toEqual(['stone'])
        })
      })

      const buildWell = (session: GameSession) => {
        expect(session.takeAnytimeAction(0, `${WELL}-build`).ok).toBe(true)
        return session.commitSelectionChoice(0, { positions: [well] })
      }

      it('does not offer to pay for a stable on a space that was used', () => {
        const session = game((_state, player) => {
          player.occupationPlayed = [DOCKWORKER, 'F116_Stonepiler']
          player.minorPlayed = [WELL, 'C056_FeedFence']
          goods(player, { wood: 2, clay: 1, reed: 2 })
        })
        session.takeAction(0, 'farm-expansion')
        const offered = values(session.commitSelectionChoice(0, { stables: [well] }))
        buildWell(session)
        rejectAll(session, offered)
        trade(session, 'reed → 1 stone', 1)
        const restored = reload(session)
        rejectAll(restored, offered)
        expect(values(undoTo(restored, 4))).toEqual(offered)
      })

      describe('a room', () => {
        const free = { row: 1, col: 1 }
        const expand = (rooms: FarmTilePosition[], stock: Partial<Resource>) => {
          const session = game((_state, player) => {
            player.houseType = 'clay'
            player.occupationPlayed = [DOCKWORKER, 'A123_FrameBuilder']
            player.minorPlayed = [WELL]
            goods(player, stock)
          })
          session.takeAction(0, 'farm-expansion')
          expect(values(session.commitSelectionChoice(0, { rooms }))).toHaveLength(2)
          return session
        }
        const tiles = (response: SessionResponse) => {
          const choosing = farm(response)
          if (choosing.farmType !== 'room') throw new Error('expected a room prompt')
          return choosing.selectableTiles
        }
        const buildOne = (session: GameSession) => {
          expect(costs(session.commitSelectionChoice(0, { rooms: [free] }))).toEqual([{ wood: 1, clay: 3, reed: 2 }, { clay: 5, reed: 2 }])
          const built = session.resolveChoice(0, values(session.getState())[1]!)
          expect(built.ok, built.error).toBe(true)
          expect(built.state.players[0]!.roomTiles).toHaveLength(3)
          expect(built.state.players[0]!.roomTiles).toContainEqual(free)
        }

        it('needs another space when the chosen one was used', () => {
          const session = expand([well], { wood: 1, clay: 5, reed: 4 })
          expect(tiles(buildWell(session))).not.toContainEqual(well)
          buildOne(reload(session))
        })

        it('can be built alone when two became too expensive', () => {
          const session = expand([well, free], { wood: 1, clay: 10, reed: 4 })
          expect(costs(trade(session, 'clay → 1 grain', 1))).toEqual([{ wood: 1, clay: 8, reed: 4 }])
          expect(tiles(trade(session, 'clay → 1 grain', 1))).toContainEqual(well)
          buildOne(reload(session))
        })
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
