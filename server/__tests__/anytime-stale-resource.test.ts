import { afterEach, describe, expect, it } from 'vitest'
import type { FarmTilePosition, GameState, PlayerState } from '../../shared/contract/types'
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
    const amounts = session.resolveChoice(0, recipe!.value.replace(/:\d+$/, `:${times}`))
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

  describe.each(['M064_FamilyBurialPlot', 'M042_DeepPlow'])('%s before the player accepts its space', card => {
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
    const reload = (session: GameSession) => {
      const fork = forkSession(session)
      sessions.push(fork)
      return fork
    }

    it('offers a space whose crop was removed', () => {
      const { session, accept } = offer(growGrain)
      removeGrain(session)
      const restored = reload(session)
      expect(positions(restored.resolveChoice(0, accept))).toContain(positionKey(freed))
      const placed = restored.commitSelectionChoice(0, { positions: [freed] })
      expect(placed.ok, placed.error).toBe(true)
    })

    it('asks for no space once the last one is used', () => {
      const { session, accept } = offer(player => {
        const kept = [...player.roomTiles, { row: 0, col: 0 }].map(positionKey)
        player.fields = getFarmyardTilePositions(player)
          .filter(tile => !kept.includes(positionKey(tile))).map(tile => ({ ...tile, stacks: [] }))
      })
      expect(session.takeAnytimeAction(0, `${WELL}-build`).ok).toBe(true)
      const restored = reload(session)
      expect(getChoiceOptions(restored.resolveChoice(0, accept)).map(({ value }) => value)).toEqual(['continue'])
      expect(request(restored.resolveChoice(0, 'continue')).kind).toBe('engine-blocked')
      expect(restored.undoStep(0).ok).toBe(true)
      expect(restored.undoStep(0).ok).toBe(true)
      expect(restored.resolveChoice(0, '__skip__').ok).toBe(true)
    })
  })
})
