import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import type { GameSession } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { resolveNonSkipChoice, resolveTriggerIfPresent } from './_helpers/trigger-select'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (state: GameState) => void, playerCount = 6) => {
  const session = createWorkSession({
    options: { playerCount },
    configure: state => {
      state.round = 14
      Object.assign(state.players[0]!.resources, { wood: 10, reed: 10, stone: 10, clay: 10, food: 5, grain: 0 })
      configure(state)
    },
  })
  sessions.push(session)
  return session
}

const take = (state: GameState, seat: number, ...ids: string[]) => {
  for (const id of ids) {
    expect(state.availableMajorImprovements).toContain(id)
    takeMajorImprovementFromSupply(state, id)
    state.players[seat]!.improvements.push(id)
  }
}

describe('Named workshops in a six-player supply', () => {
  it('Storage Barn gives each resource once for the copies owned by its player', () => {
    const session = setup(state => {
      state.players[0]!.minorHand = ['A006_StorageBarn']
      take(state, 1, 'Major_Joinery', 'Major_Pottery', 'Major_Well')
      take(state, 0, 'Major_Joinery2', 'Major_Pottery2', 'Major_Basket', 'Major_Basket2', 'Major_Well2')
    })
    const result = playMinor(session, 'A006_StorageBarn')
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 11, clay: 11, reed: 11, stone: 11 })
  })

  it.each(['Major_Joinery', 'Major_Pottery', 'Major_Basket'])('Craft Teacher teaches for free after building the second %s', id => {
    const session = setup(state => {
      take(state, 1, id)
      const player = state.players[0]!
      player.occupationPlayed = ['A131_CraftTeacher']
      player.occupationHand = ['D172_PutcherMaker']
      player.resources.food = 0
    })
    const copy = id + '2'
    const options = session.takeAction(0, 'major-improvement')
    expect(sessionOptions(options).map(o => o.value)).toContain(copy)
    const built = session.resolveChoice(0, copy)
    expect(built.state.players[0]!.improvements).toEqual([copy])
    expect(sessionOptions(built).map(o => o.value)).toContain('__skip__')
    const offer = resolveNonSkipChoice(session, built)
    expect(sessionOptions(offer).map(o => o.value)).toContain('D172_PutcherMaker')
    const learned = session.resolveChoice(0, 'D172_PutcherMaker')
    expect(learned.ok, learned.error).toBe(true)
    expect(learned.state.players[0]!.occupationPlayed).toContain('D172_PutcherMaker')
    expect(learned.state.players[0]!.resources.food).toBe(0)
  })
})

describe('Minor Improvement actions with an exposed major', () => {
  it.each([
    ['C027_Blueprint', 'Major_Joinery', { wood: 8, stone: 8 }],
    ['C027_Blueprint', 'Major_Pottery', { clay: 8, stone: 8 }],
    ['C027_Blueprint', 'Major_Basket', { reed: 8, stone: 8 }],
    ['E109_BraidMaker', 'Major_Basket', { reed: 9, stone: 9 }],
    ['E161_ElderBaker', 'Major_StoneOven', { clay: 8, stone: 7 }],
    ['D026_CarpentersYard', 'Major_Well', { wood: 10, clay: 9, stone: 7 }],
    ['D026_CarpentersYard', 'Major_Joinery', { wood: 8, stone: 7 }],
  ] as const)('%s offers and prices the visible second %s', (card, base, left) => {
    const session = setup(state => {
      const player = state.players[0]!
      player.minorHand = ['A006_StorageBarn']
      if (card === 'C027_Blueprint' || card === 'D026_CarpentersYard') player.minorPlayed = [card]
      else player.occupationPlayed = [card]
      take(state, 1, base)
    })
    const copy = base + '2'
    const menu = resolveNonSkipChoice(session, session.takeAction(0, 'meeting-place'))
    const choices = sessionOptions(menu).map(o => o.value)
    expect(choices).toContain(copy)
    expect(choices).not.toContain(base)
    const built = session.resolveChoice(0, copy)
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.improvements).toEqual([copy])
    expect(built.state.players[0]!.resources).toMatchObject(left)
    expect(built.state.availableMajorImprovements).not.toContain(copy)
    expect(built.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
  })

  it('Blueprint keeps the lower workshop covered even when the owner can pay for it', () => {
    const session = setup(state => {
      state.players[0]!.minorHand = ['A006_StorageBarn']
      state.players[0]!.minorPlayed = ['C027_Blueprint']
    })
    const menu = resolveNonSkipChoice(session, session.takeAction(0, 'meeting-place'))
    expect(sessionOptions(menu).map(o => o.value).sort()).toEqual([
      'A006_StorageBarn', 'Major_Basket', 'Major_Joinery', 'Major_Pottery',
    ])
    expect(session.resolveChoice(0, 'Major_Joinery2').ok).toBe(false)
  })
})

describe("Carpenter's Yard on a Major Improvement action", () => {
  it.each([
    ['Major_Well2', 'Major_Joinery2'],
    ['Major_Joinery2', 'Major_Well2'],
  ])('allows %s followed by %s and no third build', (first, second) => {
    const session = setup(state => {
      take(state, 1, 'Major_Well', 'Major_Joinery')
      state.players[0]!.minorPlayed = ['D026_CarpentersYard']
    })
    session.takeAction(0, 'major-improvement')
    const offer = session.resolveChoice(0, first)
    expect(sessionOptions(offer).map(o => o.value)).toContain('__skip__')
    const built = resolveNonSkipChoice(session, offer)
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.improvements).toEqual([first, second])
    expect(built.state.players[0]!.resources).toMatchObject({ wood: 8, clay: 9, stone: 4 })
    expect(built.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it('does not offer another copy of the same building', () => {
    const session = setup(state => {
      take(state, 1, 'Major_Well', 'Major_Well2')
      state.players[0]!.minorPlayed = ['D026_CarpentersYard']
    })
    session.takeAction(0, 'major-improvement')
    const result = session.resolveChoice(0, 'Major_Joinery')
    expect(result.state.availableMajorImprovements).toContain('Major_Joinery2')
    expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })
})

describe('Building on playing an occupation', () => {
  it.each([0, 1])('Basket Weaver needs its fixed price even for a second workshop (%i reed)', reed => {
    const session = setup(state => {
      take(state, 1, 'Major_Basket')
      const owner = state.players[0]!
      owner.occupationHand = ['C095_BasketWeaver']
      Object.assign(owner.resources, { stone: 1, reed })
    })
    const result = session.takeAction(0, 'lessons')
    expect(result.ok, result.error).toBe(true)
    const owner = result.state.players[0]!
    expect(owner.occupationPlayed).toContain('C095_BasketWeaver')
    expect(owner.improvements).toEqual(reed ? ['Major_Basket2'] : [])
    expect(owner.resources).toMatchObject({ stone: 1 - reed, reed: 0 })
  })

  it.each([3, 4])('Hollow Warden checks the printed cost of Fireplace 3 (%i clay)', clay => {
    const session = setup(state => {
      take(state, 1, 'Major_Fireplace1', 'Major_Fireplace2')
      state.players[0]!.occupationHand = ['A139_HollowWarden']
      state.players[0]!.resources.clay = clay
    })
    const offer = session.takeAction(0, 'lessons')
    if (clay === 3) {
      expect(offer.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
      return
    }
    expect(sessionOptions(offer).map(o => o.value)).toContain('__skip__')
    const built = resolveNonSkipChoice(session, offer)
    expect(built.state.players[0]!.improvements).toEqual(['Major_Fireplace3'])
    expect(built.state.players[0]!.resources.clay).toBe(0)
  })

  it('Miller offers the four exposed baking improvements and charges the copy selected', () => {
    const session = setup(state => {
      take(state, 1, 'Major_Fireplace1', 'Major_Fireplace2', 'Major_CookingHearth1',
        'Major_CookingHearth2', 'Major_ClayOven', 'Major_StoneOven')
      state.players[0]!.occupationHand = ['E095_Miller']
    })
    const menu = resolveNonSkipChoice(session, session.takeAction(0, 'lessons'))
    expect(sessionOptions(menu).map(o => o.value).sort()).toEqual([
      'Major_ClayOven2', 'Major_CookingHearth3', 'Major_Fireplace3', 'Major_StoneOven2',
    ])
    const built = session.resolveChoice(0, 'Major_CookingHearth3')
    expect(built.state.players[0]!.improvements).toEqual(['Major_CookingHearth3'])
    expect(built.state.players[0]!.resources.clay).toBe(4)
  })
})

describe('Returning a named improvement for an upgrade', () => {
  it.each([
    ['D060_LargePottery', 'Major_Pottery', { clay: 9, stone: 9, food: 5 }],
    ['C060_SmallPottersOven', 'Major_ClayOven', { clay: 8, stone: 10, food: 10 }],
    ['C060_SmallPottersOven', 'Major_StoneOven', { clay: 8, stone: 10, food: 10 }],
  ] as const)('%s returns only the second %s to its own pile', (card, base, costAfter) => {
    const copy = base + '2'
    const session = setup(state => {
      take(state, 1, base)
      take(state, 0, copy)
      state.players[0]!.minorHand = [card]
    })
    const result = playMinor(session, card)
    const owner = result.state.players[0]!
    expect(owner.minorPlayed).toContain(card)
    expect(owner.resources).toMatchObject(costAfter)
    expect(owner.improvements).toEqual([])
    expect(result.state.players[1]!.improvements).toEqual([base])
    expect(result.state.availableMajorImprovements).toContain(copy)
    expect(result.state.availableMajorImprovements).not.toContain(base)
  })

  it.each(['D060_LargePottery', 'C060_SmallPottersOven'])('%s returns the one unpledged copy without prompting', card => {
    const base = card === 'D060_LargePottery' ? 'Major_Pottery' : 'Major_StoneOven'
    const session = setup(state => {
      take(state, 0, base, base + '2')
      const owner = state.players[0]!
      owner.minorHand = [card]
      owner.cardStates = { [base]: { pledge: { sourceCardId: 'CWM039_Pawnbroker' } } }
    })
    const result = playMinor(session, card)
    expect(result.state.players[0]!.minorPlayed).toContain(card)
    expect(result.state.players[0]!.improvements).toEqual([base])
    expect(result.state.availableMajorImprovements).toContain(base + '2')
    expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it('allows the owner of both Potteries to choose which one to return', () => {
    const session = setup(state => {
      take(state, 0, 'Major_Pottery', 'Major_Pottery2')
      state.players[0]!.minorHand = ['D060_LargePottery']
    })
    const offer = playMinor(session, 'D060_LargePottery')
    const options = sessionOptions(offer)
    expect(options.map(o => o.labelParams?.card)).toEqual(['{card:Major_Pottery} #9', '{card:Major_Pottery2} #17'])
    const returned = session.resolveChoice(0, options[1]!.value)
    expect(returned.state.players[0]!.improvements).toEqual(['Major_Pottery'])
    expect(returned.state.availableMajorImprovements).toContain('Major_Pottery2')
  })
})

describe("Small Potter's Oven before baking", () => {
  it.each([false, true])('uses the actual price of Clay Oven 2 with Stonecutter (%s)', discounted => {
    const session = setup(state => {
      take(state, 1, 'Major_ClayOven', 'Major_StoneOven', 'Major_StoneOven2')
      const owner = state.players[0]!
      owner.minorPlayed = ['C060_SmallPottersOven']
      if (discounted) owner.occupationPlayed = ['A143_Stonecutter']
      Object.assign(owner.resources, { grain: 1, clay: 4, stone: discounted ? 0 : 1 })
    })
    const start = session.takeAction(0, 'grain-utilization')
    const offer = resolveTriggerIfPresent(session, start, 'C060_SmallPottersOven')
    expect(offer.interaction).toMatchObject({ promptKey: 'ui.interactionSmallPottersOvenBuild' })
    const built = resolveNonSkipChoice(session, offer)
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.improvements).toContain('Major_ClayOven2')
    expect(built.state.players[0]!.resources).toMatchObject({ clay: 0, stone: 0 })
  })
})

describe('Oven Site and Toolbox purchases', () => {
  it.each(['Major_ClayOven2', 'Major_StoneOven2'])('Oven Site builds %s at its fixed price', id => {
    const session = setup(state => {
      take(state, 0, 'Major_Fireplace1', 'Major_CookingHearth1')
      take(state, 1, 'Major_ClayOven', 'Major_StoneOven')
      const owner = state.players[0]!
      owner.minorHand = ['A027_OvenSite']
      Object.assign(owner.resources, { stone: 1, clay: 1 })
    })
    const offer = playMinor(session, 'A027_OvenSite')
    expect(offer.state.players[0]!.resources.wood).toBe(12)
    const menu = resolveNonSkipChoice(session, offer)
    expect(sessionOptions(menu).map(o => o.value).sort()).toEqual(['Major_ClayOven2', 'Major_StoneOven2'])
    const built = session.resolveChoice(0, id)
    expect(built.state.players[0]!.improvements).toContain(id)
    expect(built.state.players[0]!.resources).toMatchObject({ clay: 0, stone: 0 })
  })

  it('Toolbox offers all three exposed copies after building a stable', () => {
    const session = setup(state => {
      take(state, 1, 'Major_Joinery', 'Major_Pottery', 'Major_Basket')
      state.players[0]!.minorPlayed = ['B027_Toolbox']
    })
    const expand = session.takeAction(0, 'farm-expansion')
    const stable = sessionOptions(expand).find(o => o.labelKey === 'actions.stables.name')
    expect(stable).toBeDefined()
    session.resolveChoice(0, stable!.value)
    const result = session.commitSelectionChoice(0, { stables: [{ row: 0, col: 2 }] })
    expect(result.ok, result.error).toBe(true)
    const menu = resolveNonSkipChoice(session, session.resolveChoice(0, '__done__'))
    expect(sessionOptions(menu).map(o => o.value).sort()).toEqual(['Major_Basket2', 'Major_Joinery2', 'Major_Pottery2'])
    const built = session.resolveChoice(0, 'Major_Joinery2')
    expect(built.state.players[0]!.improvements).toEqual(['Major_Joinery2'])
    expect(built.state.players[0]!.resources).toMatchObject({ wood: 6, stone: 7 })
  })
})

describe('Retraining after renovation', () => {
  const renovate = (session: GameSession) => {
    const start = session.takeAction(0, 'house-redevelopment')
    expect(start.state.players[0]!.houseType).toBe('clay')
    return session.resolveChoice(0, '__skip__')
  }

  it.each([
    ['Major_Joinery2', 'Major_Pottery', ['Major_Joinery']],
    ['Major_Joinery', 'Major_Pottery2', ['Major_Pottery']],
    ['Major_Pottery2', 'Major_Basket', ['Major_Pottery']],
    ['Major_Pottery', 'Major_Basket2', ['Major_Basket']],
  ] as const)('swaps %s for %s without paying again', (from, to, coveredBy) => {
    const session = setup(state => {
      take(state, 1, ...coveredBy)
      take(state, 0, from)
      state.players[0]!.minorPlayed = ['D027_Retraining']
    })
    const offer = renovate(session)
    expect(sessionOptions(offer).map(o => o.value)).toContain('__skip__')
    const swapped = resolveNonSkipChoice(session, offer)
    expect(swapped.state.players[0]!.improvements).toEqual([to])
    expect(swapped.state.availableMajorImprovements).toContain(from)
    expect(swapped.state.availableMajorImprovements).not.toContain(to)
    expect(swapped.state.players[0]!.resources).toMatchObject({ wood: 10, clay: 8, reed: 9, stone: 10 })
  })

  it('offers all legal swaps when both Joineries and a Pottery are owned', () => {
    const session = setup(state => {
      take(state, 0, 'Major_Joinery', 'Major_Joinery2', 'Major_Pottery')
      state.players[0]!.minorPlayed = ['D027_Retraining']
    })
    const offer = renovate(session)
    const options = sessionOptions(offer)
    expect(options.map(o => o.labelParams?.card)).toEqual(expect.arrayContaining([
      '{card:Major_Joinery} #8 → {card:Major_Pottery2} #17',
      '{card:Major_Joinery2} #16 → {card:Major_Pottery2} #17',
      '{card:Major_Pottery} #9 → {card:Major_Basket} #10',
    ]))
    const second = options.find(o => o.labelParams?.card === '{card:Major_Joinery2} #16 → {card:Major_Pottery2} #17')
    const swapped = session.resolveChoice(0, second!.value)
    expect(swapped.state.players[0]!.improvements).toEqual(['Major_Joinery', 'Major_Pottery2', 'Major_Pottery'])
    expect(swapped.state.availableMajorImprovements).toContain('Major_Joinery2')
    expect(swapped.state.availableMajorImprovements).not.toContain('Major_Joinery')
  })

  it('cannot swap a pledged lower workshop', () => {
    const session = setup(state => {
      take(state, 1, 'Major_Joinery')
      take(state, 0, 'Major_Joinery2')
      const player = state.players[0]!
      player.minorPlayed = ['D027_Retraining']
      player.cardStates = { Major_Joinery2: { pledge: { sourceCardId: 'CWM039_Pawnbroker' } } }
    })
    expect(renovate(session).interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })
})


describe('Workshop identities on a two-player board', () => {
  it.each([true, false])('Storage Barn grants clay only for a Pottery identity (upgrade %s)', upgraded => {
    const session = setup(state => {
      const owner = state.players[0]!
      owner.minorHand = ['A006_StorageBarn']
      owner.minorPlayed = [upgraded ? 'D060_LargePottery' : 'C060_SmallPottersOven']
    }, 2)
    const built = playMinor(session, 'A006_StorageBarn')
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.resources.clay).toBe(upgraded ? 11 : 10)
  })

  it('Craft Teacher may teach after a Pottery upgrade', () => {
    const session = setup(state => {
      take(state, 0, 'Major_Pottery')
      const owner = state.players[0]!
      owner.minorHand = ['D060_LargePottery']
      owner.occupationPlayed = ['A131_CraftTeacher']
      owner.occupationHand = ['D172_PutcherMaker']
      owner.resources.food = 0
    }, 2)
    const built = playMinor(session, 'D060_LargePottery')
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.improvements).toEqual([])
    expect(sessionOptions(built).map(o => o.value)).toContain('__skip__')
    const offer = resolveNonSkipChoice(session, built)
    expect(sessionOptions(offer).map(o => o.value)).toContain('D172_PutcherMaker')
    const learned = session.resolveChoice(0, 'D172_PutcherMaker')
    expect(learned.state.players[0]!.occupationPlayed).toContain('D172_PutcherMaker')
    expect(learned.state.players[0]!.resources.food).toBe(0)
  })
})


it('returns the chosen Clay Oven and gains food once when two identical names are offered', () => {
  const session = setup(state => {
    take(state, 0, 'Major_ClayOven', 'Major_ClayOven2', 'Major_StoneOven')
    state.players[0]!.minorHand = ['C060_SmallPottersOven']
  })
  const offer = playMinor(session, 'C060_SmallPottersOven')
  const options = sessionOptions(offer)
  expect(options.map(o => o.labelParams?.card)).toEqual(['{card:Major_ClayOven} #5', '{card:Major_ClayOven2} #14', undefined])
  const returned = session.resolveChoice(0, options[1]!.value)
  expect(returned.ok, returned.error).toBe(true)
  expect(returned.state.players[0]!.improvements).toEqual(['Major_ClayOven', 'Major_StoneOven'])
  expect(returned.state.availableMajorImprovements).toContain('Major_ClayOven2')
  expect(returned.state.players[0]!.resources.food).toBe(10)
})
