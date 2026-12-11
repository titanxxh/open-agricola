import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { choose, restoreSession } from './_helpers/card-play-lifecycle'
import { sessionOptions } from './_helpers/card-regression-session'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const BOUNDARY = 'cannot undo past boundary'
const WOOD_CUTTER = 'A116_WoodCutter'
const WOOD_CARRIER = 'A117_WoodCarrier'
const FIREWOOD_COLLECTOR = 'A119_FirewoodCollector'
const RAMMED_CLAY = 'A016_RammedClay'
const MOONSHINE = 'B003_Moonshine'
const YOUNG_ARTIST = 'C171_YoungArtist'
const MONK = 'CFL034_FranciscanMonk'
const REVEREND = 'C178_OnSiteReverend'
const FATHER = 'PS03'
const COMPLETE_FATHER = 'complete-parent-father'
const MINOR_DECK = ['A001_Shelter', 'A002_ShiftingCultivation', 'A004_Baseboards', 'C015_Trellis']
const OCCUPATION_DECK = ['A100_Curator', 'A101_CookeryOutfitter', 'A102_Grocer', 'A103_Portmonger']

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(
  configure: (state: GameState) => void, prepare?: (state: GameState) => void, options?: InitialStateOptions,
): GameSession {
  const session = createWorkSession({ configure, options })
  sessions.push(session)
  if (prepare) {
    prepare(session.state)
    expect(session.loadState(session.state).ok).toBe(true)
  }
  return session
}

function expectUndoRefused(session: GameSession): { undoStep?: string; undoAction?: string } {
  const current = session.getState()
  expect(current.interaction.allowedCommands).not.toContain('undoStep')
  expect(current.interaction.allowedCommands).not.toContain('undoAction')
  expect(current.historyLength).toBe(0)
  expect(current.hasActionStartSnapshot).toBe(false)
  return {
    undoStep: assertRejectedUnchanged(session, () => session.undoStep()).error,
    undoAction: assertRejectedUnchanged(session, () => session.undoAction()).error,
  }
}

function expectUndoSealed(session: GameSession): void {
  expect(expectUndoRefused(session)).toEqual({ undoStep: BOUNDARY, undoAction: BOUNDARY })
}

function expectUndoOffered(response: SessionResponse): void {
  expect(response.ok, response.error).toBe(true)
  expect(response.interaction.allowedCommands).toEqual(expect.arrayContaining(['undoStep', 'undoAction']))
  expect(response.historyLength).toBeGreaterThan(0)
  expect(response.hasActionStartSnapshot).toBe(true)
}

const pen = (index: number, animalType: 'sheep' | 'boar' | 'cattle'): PlayerState['pastures'][number] => ({
  id: `pen-${index}`, tiles: [{ row: 2, col: index }], animalType, animalCount: 1,
})

describe('father parent draw', () => {
  const fatherSession = () => setup(state => {
    state.enableParentCards = true
    const owner = state.players[0]!
    owner.parentCards = { mother: 'PR01', father: FATHER }
    owner.pastures = [pen(0, 'sheep'), pen(1, 'boar'), pen(2, 'cattle')]
    state.ordinaryCardDecks = { minor: [...MINOR_DECK], occupation: [...OCCUPATION_DECK] }
  })

  it('seals undo once the candidates are shown and keeps it sealed after a candidate is kept', () => {
    const session = fatherSession()
    const tiers = session.takeAnytimeAction(0, COMPLETE_FATHER)
    expect(sessionOptions(tiers).map(option => option.value)).toEqual(['PS03:1', 'PS03:2', 'PS03:3'])
    expect(tiers.interaction.allowedCommands).toContain('undoStep')

    const shown = choose(session, tiers, 'PS03:3')
    const draws = Object.values(shown.state.ordinaryCardDrawChoices)
    expect(draws.map(draw => draw.candidates)).toEqual([MINOR_DECK.slice(0, 3), OCCUPATION_DECK.slice(0, 3)])
    expect(shown.state.ordinaryCardDecks).toEqual({ minor: MINOR_DECK.slice(3), occupation: OCCUPATION_DECK.slice(3) })
    expect(shown.interaction).toMatchObject({ stateId: 'idle', allowedCommands: [] })
    expectUndoSealed(session)
    expect(Object.values(session.state.ordinaryCardDrawChoices)).toEqual(draws)

    const [minor, occupation] = draws
    assert(minor && occupation)
    const keptMinor = session.resolveOrdinaryCardDrawChoice(0, minor.id, minor.candidates[1]!)
    expect(keptMinor.ok, keptMinor.error).toBe(true)
    expectUndoSealed(session)
    const keptBoth = session.resolveOrdinaryCardDrawChoice(0, occupation.id, occupation.candidates[2]!)
    expect(keptBoth.ok, keptBoth.error).toBe(true)
    expect(keptBoth.state.players[0]!.minorHand).toContain(minor.candidates[1])
    expect(keptBoth.state.players[0]!.occupationHand).toContain(occupation.candidates[2])
    expect(keptBoth.state.ordinaryCardDrawChoices).toEqual({})
    expect(keptBoth.interaction.stateId).toBe('idle')
    expect(keptBoth.interaction.allowedCommands).toContain('takeAction')
    expectUndoSealed(session)
  })

  it('lets a later worker action be undone without returning to the tier choice', () => {
    const session = fatherSession()
    const shown = choose(session, session.takeAnytimeAction(0, COMPLETE_FATHER), 'PS03:1')
    const [draw] = Object.values(shown.state.ordinaryCardDrawChoices)
    assert(draw)
    expect(session.resolveOrdinaryCardDrawChoice(0, draw.id, draw.candidates[0]!).ok).toBe(true)

    expect(session.takeAction(0, 'farmland').interaction.request.kind).toBe('farm-select')
    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.interaction.stateId).toBe('idle')
    expect(undone.state.players[0]!.minorHand).toContain(draw.candidates[0])
    expect(undone.state.ordinaryCardDecks.minor).toEqual(MINOR_DECK.slice(3))
    expectUndoSealed(session)
  })
})

describe('draw-ordinary-cards leaf', () => {
  const harvestSession = (firstToFeed: number) => setup(state => {
    state.round = 4
    for (const [seat, player] of state.players.entries()) {
      Object.assign(player.resources, { food: 3, grain: 2 })
      player.startPlayer = seat === firstToFeed
    }
    const owner = state.players[0]!
    owner.occupationPlayed = [YOUNG_ARTIST]
    owner.improvements = ['Major_Fireplace1']
    state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== 'Major_Fireplace1')
    state.ordinaryCardDecks.minor = [...MINOR_DECK]
  }, state => {
    for (const player of state.players) markAllWorkersUsed(state, player)
  })

  const reachYoungArtist = (session: GameSession): SessionResponse => {
    let response = session.performRoundEnd()
    for (let step = 0; step < 4 && response.interaction.stateId === 'wait'
      && response.interaction.request.kind === 'select-trigger'; step++) {
      const trigger = sessionOptions(response).find(option => option.sourceCard === YOUNG_ARTIST || option.value === YOUNG_ARTIST)
      assert(trigger, JSON.stringify(response.interaction))
      response = choose(session, response, trigger.value)
    }
    expect(response.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: YOUNG_ARTIST })
    return response
  }

  const draw = (session: GameSession): SessionResponse => {
    const offer = reachYoungArtist(session)
    const option = sessionOptions(offer).find(entry => JSON.stringify(entry).includes('draw-ordinary-cards'))
    assert(option, JSON.stringify(offer.interaction))
    const drawn = choose(session, offer, option.value)
    expect(drawn.state.players[0]!.minorHand).toEqual(['__test_placeholder__', ...MINOR_DECK.slice(0, 2)])
    expect(drawn.state.ordinaryCardDecks.minor).toEqual(MINOR_DECK.slice(2))
    return drawn
  }

  it('seals undo by itself when the owner is also the first seat to feed', () => {
    const session = harvestSession(0)
    expect(draw(session).interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, request: { kind: 'feed' } })
    expectUndoSealed(session)
  })

  it('refuses undo when the first seat to feed is the other player', () => {
    const session = harvestSession(1)
    expect(draw(session).interaction).toMatchObject({ stateId: 'wait', playerIndex: 1, request: { kind: 'feed' } })
    expectUndoRefused(session)
  })

  it('keeps undo open when the owner declines the draw', () => {
    const session = harvestSession(0)
    const declined = choose(session, reachYoungArtist(session), '__skip__')
    expect(declined.state.players[0]!.minorHand).toEqual(['__test_placeholder__'])
    expect(declined.state.ordinaryCardDecks.minor).toEqual(MINOR_DECK)
    expect(declined.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, request: { kind: 'feed' } })
    expect(declined.interaction.allowedCommands).toContain('undoStep')
    const undone = session.undoStep()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: YOUNG_ARTIST })
  })
})

describe('start card draw at the start of a harvest', () => {
  const harvestSession = (minorPlayed: string[]) => setup(state => {
    state.round = 4
    for (const [seat, player] of state.players.entries()) {
      Object.assign(player.resources, { food: 10, fuel: 10 })
      player.startPlayer = seat === 0
    }
    const owner = state.players[0]!
    owner.minorPlayed = minorPlayed
    owner.occupationPlayed = [REVEREND]
  }, state => {
    for (const player of state.players) markAllWorkersUsed(state, player)
  }, { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true })

  const reachReverend = (session: GameSession): SessionResponse => {
    let response = session.performRoundEnd()
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'select-trigger') {
      response = choose(session, response, REVEREND)
    }
    expect(response.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: REVEREND })
    return response
  }

  const takeWood = (session: GameSession, offer: SessionResponse): SessionResponse => {
    const wood = offer.state.players[0]!.resources.wood
    const taken = choose(session, offer, sessionOptions(offer)[0]!.value)
    expect(taken.state.players[0]!.resources.wood).toBe(wood + 1)
    expect(taken.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0 })
    return taken
  }

  it.each(['M104_WildHarvest', 'M102_SavingsDeposit'])('seals undo once %s draws inside its owner\'s answer', cardId => {
    const session = harvestSession([cardId])
    const offer = reachReverend(session)
    expect(offer.interaction.allowedCommands).toContain('undoStep')
    expect(offer.historyLength).toBeGreaterThan(0)
    expect(offer.state.rngTick ?? 0).toBe(0)
    expect(takeWood(session, offer).state.rngTick).toBe(1)
    expectUndoSealed(session)
    expect(session.state.rngTick).toBe(1)
  })

  it('keeps undo open after the same answer when no start card is drawn', () => {
    const session = harvestSession([])
    const offer = reachReverend(session)
    const request = JSON.stringify(offer.interaction.request)
    const taken = takeWood(session, offer)
    expect(taken.state.rngTick ?? 0).toBe(0)
    expect(taken.interaction.allowedCommands).toContain('undoStep')
    const undone = session.undoStep()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: REVEREND })
    expect(JSON.stringify(undone.interaction.request)).toBe(request)
  })
})

describe('B003_Moonshine pass', () => {
  const moonshineSession = (playerCount = 2) => setup(state => {
    const owner = state.players[0]!
    owner.minorHand = [MOONSHINE]
    owner.occupationHand = [WOOD_CUTTER, WOOD_CARRIER]
    Object.assign(owner.resources, { food: 3, wood: 1 })
  }, undefined, { playerCount })

  const buyMoonshine = (session: GameSession): SessionResponse => {
    let response = session.takeAction(0, 'meeting-place')
    for (let step = 0; step < 4 && response.ok && response.interaction.sourceCard !== MOONSHINE; step++) {
      const next = sessionOptions(response).find(option => option.value === MOONSHINE)
        ?? sessionOptions(response).find(option => option.value.startsWith('action-improvement-'))
      assert(next, JSON.stringify(response.interaction))
      response = choose(session, response, next.value)
    }
    expect(sessionOptions(response).map(option => option.value)).toEqual(['play', 'pass'])
    return response
  }

  const expectPassSealed = (session: GameSession, passed: SessionResponse, pick: string) => {
    const [owner, next] = passed.state.players
    expect(owner!.occupationHand).not.toContain(pick)
    expect(next!.occupationHand).toContain(pick)
    expect(passed.privateEvents).toContainEqual(expect.objectContaining({
      type: 'private.handChanged', recipientPlayerId: next!.id, cardIds: [pick], sourceCard: MOONSHINE,
    }))
    expectUndoSealed(session)
    expect(session.state.players[1]!.occupationHand).toContain(pick)
  }

  it('seals undo when the pick is passed right after the roll', () => {
    const session = moonshineSession()
    const rolled = buyMoonshine(session)
    const pick = String(rolled.interaction.promptParams?.cardId)
    expectPassSealed(session, choose(session, rolled, 'pass'), pick)
  })

  const discardWoodAfterRoll = (session: GameSession): { back: SessionResponse; pick: string } => {
    const rolled = buyMoonshine(session)
    const discard = session.takeAnytimeAction(0, 'discard-goods')
    expect(discard.ok, discard.error).toBe(true)
    const back = session.commitSelectionChoice(0, { resourceCounts: { wood: 1 } })
    expect(back.ok, back.error).toBe(true)
    expect(back.state.players[0]!.resources.wood).toBe(0)
    expect(back.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: MOONSHINE })
    expect(back.interaction.allowedCommands).toContain('undoStep')
    return { back, pick: String(rolled.interaction.promptParams?.cardId) }
  }

  it('seals undo when a completed anytime action separates the roll from the pass', () => {
    const session = moonshineSession()
    const { back, pick } = discardWoodAfterRoll(session)
    expectPassSealed(session, choose(session, back, 'pass'), pick)
  })

  it('keeps undo open after the same pass in a solo game, where no other hand receives the pick', () => {
    const session = moonshineSession(1)
    const { back, pick } = discardWoodAfterRoll(session)
    const passed = choose(session, back, 'pass')
    expect(passed.state.players[0]!.occupationHand).not.toContain(pick)
    expect(passed.privateEvents?.some(event => event.recipientPlayerId !== passed.state.players[0]!.id) ?? false).toBe(false)
    expect(passed.interaction.allowedCommands).toContain('undoStep')
    const undone = session.undoStep()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.interaction).toEqual(back.interaction)
    expect(undone.state.players[0]!.occupationHand).toContain(pick)
  })
})

describe('CFL034_FranciscanMonk exchange', () => {
  it('seals undo with the draw leaf alone, also after a save paused at the discard prompt is restored', () => {
    const paused = setup(state => {
      const owner = state.players[0]!
      owner.occupationPlayed = [MONK]
      owner.minorHand = [RAMMED_CLAY, 'C004_WritingBoards']
      state.ordinaryCardDecks.occupation = [...OCCUPATION_DECK]
    })
    expect(paused.takeAction(0, 'farmland').interaction.request.kind).toBe('farm-select')
    expect(paused.takeAnytimeAction(0, `${MONK}-exchange`).interaction)
      .toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionDiscardFromHand' })

    const session = restoreSession(paused)
    sessions.push(session)
    const drawn = choose(session, session.getState(), RAMMED_CLAY)
    expect(drawn.state.players[0]!.minorHand).toEqual(['C004_WritingBoards'])
    expect(drawn.state.players[0]!.occupationHand).toEqual(['__test_placeholder__', OCCUPATION_DECK[0]])
    expect(drawn.interaction.request.kind).toBe('farm-select')
    expectUndoSealed(session)
  })
})

describe('dev commands', () => {
  const plowing = () => {
    const session = setup(state => { state.players[1]!.occupationHand = [WOOD_CUTTER] })
    const plow = session.takeAction(0, 'farmland')
    expect(plow.interaction.request.kind).toBe('farm-select')
    expectUndoOffered(plow)
    return session
  }

  it('devDrawCard seals undo after dealing a hand card', () => {
    const session = plowing()
    const drawn = session.devDrawCard(0, FIREWOOD_COLLECTOR)
    expect(drawn.ok, drawn.error).toBe(true)
    expect(drawn.state.players[0]!.occupationHand).toEqual(['__test_placeholder__', FIREWOOD_COLLECTOR])
    expectUndoSealed(session)
  })

  it('devPlayCard seals undo after revealing a hand card', () => {
    const session = plowing()
    const played = session.devPlayCard(0, WOOD_CUTTER)
    expect(played.ok, played.error).toBe(true)
    expect(played.state.players[1]!.occupationHand).toEqual([])
    expect(played.state.players[0]!.occupationPlayed).toContain(WOOD_CUTTER)
    expectUndoSealed(session)
  })

  it('keeps undo open when a dev command shows nothing hidden', () => {
    const session = plowing()
    expectUndoOffered(session.devDrawCard(0, 'Major_Fireplace1'))
    const played = session.devPlayCard(0, FIREWOOD_COLLECTOR)
    expect(played.state.players[0]!.occupationPlayed).toContain(FIREWOOD_COLLECTOR)
    expectUndoOffered(played)
    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.interaction.stateId).toBe('idle')
    expect(undone.state.players[0]!.occupationPlayed).not.toContain(FIREWOOD_COLLECTOR)
  })
})

describe('card play from hand', () => {
  it.each([
    { space: 'lessons', cardId: WOOD_CUTTER, hand: 'occupationHand', played: 'occupationPlayed' },
    { space: 'meeting-place', cardId: RAMMED_CLAY, hand: 'minorHand', played: 'minorPlayed' },
  ] as const)('keeps undoStep and undoAction after playing $cardId from hand', ({ space, cardId, hand, played }) => {
    const session = setup(state => { state.players[0]![hand] = [cardId] })
    const play = (): SessionResponse => {
      let response = session.takeAction(0, space)
      for (let step = 0; step < 4 && response.state.players[0]![hand].includes(cardId); step++) {
        const next = sessionOptions(response).find(option => option.value === cardId)
          ?? sessionOptions(response).find(option => option.value.startsWith('action-improvement-'))
        assert(next, JSON.stringify(response.interaction))
        response = choose(session, response, next.value)
      }
      expect(response.state.players[0]![played]).toContain(cardId)
      expectUndoOffered(response)
      return response
    }

    play()
    const stepped = session.undoStep()
    expect(stepped.ok, stepped.error).toBe(true)
    expect(stepped.state.players[0]![hand]).toContain(cardId)
    expect(stepped.state.players[0]![played]).not.toContain(cardId)
    expect(session.undoAction().interaction.stateId).toBe('idle')

    play()
    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.interaction.stateId).toBe('idle')
    expect(undone.state.players[0]![hand]).toContain(cardId)
    expect(undone.state.players[0]![played]).not.toContain(cardId)
  })
})
