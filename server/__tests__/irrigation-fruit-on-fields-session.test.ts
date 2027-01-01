import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { Crop } from '../../shared/contract/field-crops'
import type { Field, GameState, PlayerState } from '../../shared/contract/types'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { answerHarvest, createIrrigationGame, enterHarvestRound, irrigationVariants, space } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const planted = (row: number, col: number, kind: Crop, remaining = 2): Field => ({ row, col, stacks: [{ kind, remaining }] })
const first = (session: GameSession) => session.state.players[0]!
const ok = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  return response
}
const asked = (response: SessionResponse) => response.interaction.stateId === 'wait' ? response.interaction : undefined
const pick = (session: GameSession, response: SessionResponse, wanted: (value: string) => boolean) => {
  const option = asked(response)?.request.options?.find(({ value }) => wanted(value))
  if (!option) throw new Error(JSON.stringify(response.interaction))
  return ok(session.resolveChoice(0, option.value))
}

describe.each(irrigationVariants)('cards that name crops also take fruit on a field: %s', (_name, options: InitialStateOptions) => {
  const game = (cards: string[], configure: (state: GameState, player: PlayerState) => void) => {
    const session = createIrrigationGame((state, player) => {
      player.minorPlayed = ['W087_BerryBushes', ...cards.filter(id => id !== 'B115_TinsmithMaster')]
      player.occupationPlayed = cards.filter(id => id === 'B115_TinsmithMaster')
      configure(state, player)
    }, options)
    sessions.push(session)
    return session
  }
  const sow = (session: GameSession, crop: Crop) => {
    const response = ok(session.takeAction(0, 'grain-utilization'))
    if (asked(response)?.request.kind === 'choice') pick(session, response, value => value.includes('sow'))
    return ok(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 4, crop }] }))
  }
  const seeds = (state: GameState, player: PlayerState) => {
    revealRoundSpaces(state, 'grain-utilization')
    player.fields = [{ row: 0, col: 4, stacks: [] }]
    Object.assign(player.resources, { fruit: 2, vegetable: 2 })
  }
  const pastureBeside = (player: PlayerState) => {
    player.pastures = [{ id: 'p', tiles: [{ row: 0, col: 3 }], animalType: null, animalCount: 0 }]
    player.fenceSegments = ['H-0-3', 'H-1-3', 'V-0-3', 'V-0-4'].map(edge => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } }))
  }

  it.each([
    ['B115_TinsmithMaster', 'fruit', true],
    ['B115_TinsmithMaster', 'vegetable', true],
    ['E071_CowPatty', 'fruit', true],
    ['E071_CowPatty', 'vegetable', true],
    ['H072_PlanterBox', 'fruit', false],
  ] as const)('%s offers 1 more when %s is sown: %s', (card, crop, offered) => {
    const session = game([card], (state, player) => {
      seeds(state, player)
      pastureBeside(player)
      player.roomTiles.push({ row: 1, col: 4 })
    })
    const response = sow(session, crop)
    expect(asked(response)?.promptParams?.triggerCardId === card).toBe(offered)
    if (offered) ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }] }))
    expect(first(session).fields[0]!.stacks).toEqual([{ kind: crop, remaining: offered ? 3 : 2 }])
  })

  it.each(['fruit', 'vegetable'] as const)('CFL001_FarmCart sows %s on a grain field, also when it is the only seed', crop => {
    const session = game(['CFL001_FarmCart'], (state, player) => {
      revealRoundSpaces(state, 'grain-utilization')
      player.fields = [planted(0, 4, 'grain')]
      Object.assign(player.resources, { grain: 0, fruit: 0, vegetable: 0, [crop]: 1 })
    })
    sow(session, crop)
    expect(first(session).fields[0]!.stacks.map(({ kind }) => kind).sort()).toEqual(['grain', crop].sort())
    expect(first(session).resources[crop]).toBe(0)
  })

  it('F073_Bathroom keeps fruit turned into food and adds it to a sown fruit field', () => {
    const session = game(['F073_Bathroom'], (state, player) => {
      seeds(state, player)
      player.improvements = ['Major_Fireplace1']
    })
    const menu = asked(ok(session.takeAnytimeAction(0, 'exchange')))!
    const cook = menu.request.options!.find(option => JSON.stringify(option).includes('fruit') && !option.disabled)!
    ok(session.resolveChoice(0, `bulk:${cook.value.split(':')[1]}=1`))
    expect(first(session).resources.fruit).toBe(1)
    expect(first(session).cardStates.F073_Bathroom?.counters).toMatchObject({ fruit: 1 })
    const chosen = pick(session, sow(session, 'fruit'), value => value === 'F073_Bathroom')
    pick(session, chosen, value => value !== '__skip__')
    ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }] }))
    expect(first(session).fields[0]!.stacks).toEqual([{ kind: 'fruit', remaining: 3 }])
    expect(first(session).cardStates.F073_Bathroom?.counters?.fruit ?? 0).toBe(0)
  })

  it('A072_CalciumFertilizers grows fruit fields, but not mixed ones', () => {
    const session = game(['A072_CalciumFertilizers'], (state, player) => {
      revealRoundSpaces(state, 'western-quarry')
      space(state, 'western-quarry').resources = { stone: 1 }
      player.fields = [planted(0, 4, 'fruit'), { row: 1, col: 4, stacks: [{ kind: 'grain', remaining: 1 }, { kind: 'fruit', remaining: 1 }] }]
    })
    ok(session.takeAction(0, 'western-quarry'))
    expect(first(session).fields.map(({ stacks }) => stacks.map(({ remaining }) => remaining))).toEqual([[3], [1, 1]])
  })

  it('E073_Scythe harvests a whole fruit field', () => {
    const session = game(['E073_Scythe'], (state, player) => {
      player.fields = [planted(0, 4, 'fruit')]
      enterHarvestRound(state)
    })
    answerHarvest(session, pick(session, ok(session.performRoundEnd()), value => value !== '__skip__'))
    expect(first(session).fields[0]!.stacks).toEqual([])
    expect(first(session).resources.fruit).toBe(2)
  })

  it('A071_ClearingSpade moves 1 fruit to an empty field', () => {
    const session = game(['A071_ClearingSpade'], (_state, player) => {
      player.fields = [planted(0, 4, 'fruit'), { row: 1, col: 4, stacks: [] }]
    })
    ok(session.takeAnytimeAction(0, 'A71-clearing-spade-anytime'))
    const response = ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }] }))
    if (asked(response)?.request.kind === 'selection') ok(session.commitSelectionChoice(0, { positions: [{ row: 1, col: 4 }] }))
    expect(first(session).fields.map(({ stacks }) => stacks)).toEqual([[{ kind: 'fruit', remaining: 1 }], [{ kind: 'fruit', remaining: 1 }]])
  })

  it.each([[1, false], [2, true]])('D008_FernSeeds with %i planted fruit fields can be played: %s', (count, playable) => {
    const session = game([], (_state, player) => {
      player.minorHand = ['D008_FernSeeds']
      player.fields = [...[0, 1].slice(0, count).map(row => planted(row, 4, 'fruit')), { row: 2, col: 4, stacks: [] }]
    })
    expect(JSON.stringify(ok(session.takeAction(0, 'meeting-place')).interaction).includes('D008_FernSeeds')
      || !first(session).minorHand.includes('D008_FernSeeds')).toBe(playable)
  })
})
