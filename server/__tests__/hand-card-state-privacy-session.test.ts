import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { setActiveWorkerCount, setWorkersAtHome } from '../../shared/domain/player'
import { serializeSessionSnapshot } from '../../shared/session/serialization'
import type { GameSession } from '../game/authoritative-session'
import { cardSession, disposeCardSessions, ok, stock } from './_helpers/single-card-session'
import { seenBy } from './_helpers/viewer-payload'
import { commit, option, turn, wholeRound, type Answer } from './_helpers/whole-round'

const PIPE = 'A053_Claypipe'
const GATHERERS = 'F117_WoodGatherers'
const PARQUET = 'F118_ParquetSetter'
const REGISTRY = 'D036_BreedRegistry'
const IMPROVEMENTS = 'G038_CustomImprovements'
const BOOKS = 'G021_StoryBooks'
const SCHOOL = 'CFL004_EducationalBuilding'
const COWBOY = 'F102_CowboyAndMother'
const OVERSEER = 'H088_FenceOverseer'
const SCRIBBLER = 'CFL052_Scribbler'
const PATRIOT = 'CFL056_FlemishPatriot'
const BORROWER = 'CWM006_Borrower'
const BASSINET = 'A025_Bassinet'
const GIMLET = 'F014_Gimlet'
const SAWHORSE = 'H076_Sawhorse'
const ALMSHOUSE = 'CWM056_Almshouse'
const CRIB = 'CWM072_Crib'
const AQUAVIT = 'G055_Aquavit'
const WOODSHACKER = 'D176_Woodshacker'
const RETURNEE = 'H112_Returnee'
const CLASSIC_RETURNEE = 'CFL044_Returnee'
const BIRTHSTONE = 'F029_Birthstone'
const HOME_GARDEN = 'CWM089_HomeGarden'
const CARRIER = 'F109_BreadCarrier'
const FLAGON = 'H052_Flagon'
const CHANGEOVER = 'D071_Changeover'
const OTHER_MINOR = 'A050_MilkJug'
const OTHER_OCCUPATION = 'A132_Publican'
afterEach(disposeCardSessions)

type Played = { session: GameSession; holder: number }
const storedBeforeBroadcast = (session: GameSession): GameSession => {
  serializeSessionSnapshot(session.state, session)
  return session
}
const holding = (kind: 'minorHand' | 'occupationHand', card: string, configure: (player: PlayerState, state: GameState) => void, holder = 0, reveal: string[] = []): Played => ({
  holder,
  session: storedBeforeBroadcast(wholeRound({ round: 5, reveal }, (player, state) => {
    for (const seat of state.players) seat.resources.food = 20
    state.players[holder]![kind] = [card]
    configure(player, state)
  })),
})
const room = [option('actions.construct.name'), commit({ rooms: [{ row: 0, col: 0 }] })]
const choose = (value: string): Answer => ({ playerIndex }, session) => session.resolveChoice(playerIndex, value)
const then = ({ session, holder }: Played, act: (session: GameSession) => void): Played => {
  act(session)
  turn(session, session.state.currentPlayerIndex, 'day-laborer')
  return { session, holder }
}

const buildRoom = (holder: number) => (card: string) => then(
  holding('occupationHand', card, player => Object.assign(player.resources, { wood: 5, reed: 2 }), holder),
  session => turn(session, 0, 'farm-expansion', ...room))
const buildAnytimeStable = (kind: 'minorHand' | 'occupationHand') => (card: string) => then(
  holding(kind, card, player => {
    player.occupationPlayed = ['C094_StableCleaner']
    player.resources.wood = 1
    player.pastures = []
  }),
  session => {
    ok(session.takeAnytimeAction(0, 'C94-stable-cleaner-anytime'))
    ok(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 2 }] }))
  })
const useDayLaborer = (kind: 'minorHand' | 'occupationHand') => (card: string) => then(holding(kind, card, () => undefined), () => undefined)
const useForest = (card: string) => then(holding('occupationHand', card, () => undefined), session => turn(session, 0, 'forest'))
const renovate = (card: string) => then(
  holding('minorHand', card, player => Object.assign(player.resources, { clay: 2, reed: 1 }), 0, ['house-redevelopment']),
  session => turn(session, 0, 'house-redevelopment'))
const takeBeggingMarker = (kind: 'minorHand' | 'occupationHand') => (card: string) => then(
  holding(kind, card, player => {
    player.occupationPlayed = ['C094_StableCleaner', 'H125_Dockworker']
    player.minorHand = [...player.minorHand.filter(held => held === card), AQUAVIT]
  }),
  session => turn(session, 0, 'meeting-place', option('actions.improvement.name')))
const buildFences = (card: string) => then(
  holding('minorHand', card, player => {
    player.resources.wood = 4
    player.pastures = []
  }, 0, ['fencing']),
  session => turn(session, 0, 'fencing', commit({ edges: ['H-0-0', 'H-1-0', 'V-0-0', 'V-0-1'], palisadeEdges: [] })))
const takeWood = (holder: number) => (card: string) => then(
  holding('minorHand', card, () => undefined, holder), session => turn(session, 0, 'forest'))
const exchangeWood = (card: string) => then(
  holding('minorHand', card, player => {
    player.occupationPlayed = ['H125_Dockworker']
    player.resources.wood = 3
  }),
  session => {
    const menu = ok(session.takeAnytimeAction(0, 'exchange'))
    if (menu.interaction.stateId !== 'wait') throw new Error('no exchange menu')
    ok(session.resolveChoice(0, menu.interaction.request.options!.find(entry => entry.sourceCard === 'H125_Dockworker'
      && entry.effectPreview?.resourcesGained?.stone === 1)!.value))
  })
const withSheepMarket = (card: string) => holding('minorHand', card, (player, state) => {
  Object.assign(player.resources, { wood: 5, reed: 2 })
  stock(state, 'sheep-market', { sheep: 1 })
}, 0, ['sheep-market'])
const undone = (session: GameSession, spaceId: string, ...answers: Answer[]) => {
  let response = ok(session.takeAction(0, spaceId))
  for (const answer of answers) {
    if (response.interaction.stateId !== 'wait') throw new Error(`no ${spaceId} prompt`)
    response = ok(answer(response.interaction, session))
  }
  ok(session.undoAction())
}
const takeSheep = (card: string) => then(withSheepMarket(card), session => turn(session, 0, 'sheep-market'))
const takeSheepAfterUndo = (card: string) => then(withSheepMarket(card), session => {
  undone(session, 'farm-expansion', ...room)
  turn(session, 0, 'sheep-market')
})
const undoSheep = (card: string) => then(withSheepMarket(card), session => {
  undone(session, 'sheep-market')
  turn(session, 0, 'farm-expansion', ...room)
  turn(session, 1, 'forest')
  turn(session, 0, 'sheep-market')
})
const buyMajor = (card: string) => then(
  holding('minorHand', card, player => { player.resources.clay = 2 }, 0, ['major-improvement']),
  session => turn(session, 0, 'major-improvement', choose('Major_Fireplace1')))
const buildMajor = (kind: 'minorHand' | 'occupationHand', major: string) => (card: string) => then(
  holding(kind, card, (player, state) => {
    state.availableMajorImprovements = [major]
    Object.assign(player.resources, { wood: 1, clay: 3, stone: 3 })
  }, 0, ['major-improvement']),
  session => turn(session, 0, 'major-improvement', choose(major)))
const growFamily = (card: string) => then(
  holding('minorHand', card, player => {
    player.rooms = 3
    player.roomTiles.push({ row: 0, col: 0 })
  }, 0, ['wish-children']),
  session => turn(session, 0, 'wish-children'))
const growFamilyAfterDraw = (card: string) => then({
  holder: 0,
  session: cardSession({ round: 12, reveal: ['urgent-wish-children'] }, player => { player.minorHand = [card] }),
}, session => turn(session, 0, 'urgent-wish-children'))
const placeThirdPerson = (card: string) => then({
  holder: 0,
  session: cardSession({ round: 11 }, (player, state) => {
    player.minorHand = [card]
    setActiveWorkerCount(player, 3)
    setWorkersAtHome(state, player, 1)
  }),
}, session => turn(session, 0, 'fishing'))
const reapToOne = (card: string) => then({
  holder: 0,
  session: storedBeforeBroadcast(wholeRound({ round: 4 }, (player, state) => {
    for (const seat of state.players) seat.resources.food = 20
    player.minorHand = [card]
    player.fields = [{ row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 2 }] }]
  })),
}, () => undefined)

describe('What a card stores while in hand', () => {
  it.each<[string, string, string, (card: string) => Played]>([
    ['a room its holder pays for', GATHERERS, OTHER_OCCUPATION, buildRoom(0)],
    ['a room another player pays for', GATHERERS, OTHER_OCCUPATION, buildRoom(1)],
    ['a stable its holder builds at any time', GATHERERS, OTHER_OCCUPATION, buildAnytimeStable('occupationHand')],
    ['a stable its holder builds at any time', OVERSEER, OTHER_OCCUPATION, buildAnytimeStable('occupationHand')],
    ['a stable its holder builds at any time', GIMLET, OTHER_MINOR, buildAnytimeStable('minorHand')],
    ['fences its holder builds', SAWHORSE, OTHER_MINOR, buildFences],
    ['an action space use', COWBOY, OTHER_OCCUPATION, useDayLaborer('occupationHand')],
    ['an action space use', SCRIBBLER, OTHER_OCCUPATION, useDayLaborer('occupationHand')],
    ['an action space use', PATRIOT, OTHER_OCCUPATION, useDayLaborer('occupationHand')],
    ['an action space use', BASSINET, OTHER_MINOR, useDayLaborer('minorHand')],
    ['an action space use', RETURNEE, OTHER_OCCUPATION, useDayLaborer('occupationHand')],
    ['an action space use', CLASSIC_RETURNEE, OTHER_OCCUPATION, useDayLaborer('occupationHand')],
    ['a wood accumulation space use', WOODSHACKER, OTHER_OCCUPATION, useForest],
    ['the start of a round', BIRTHSTONE, OTHER_MINOR, useDayLaborer('minorHand')],
    ['the start of a work phase', PARQUET, OTHER_OCCUPATION, useDayLaborer('occupationHand')],
    ['a renovation its holder makes', HOME_GARDEN, OTHER_MINOR, renovate],
    ['an oven its holder builds', CARRIER, OTHER_OCCUPATION, buildMajor('occupationHand', 'Major_ClayOven')],
    ['a well its holder builds', FLAGON, OTHER_MINOR, buildMajor('minorHand', 'Major_Well')],
    ['a begging marker its holder receives', BORROWER, OTHER_OCCUPATION, takeBeggingMarker('occupationHand')],
    ['a begging marker its holder receives', ALMSHOUSE, OTHER_MINOR, takeBeggingMarker('minorHand')],
    ['wood its holder gains', PIPE, OTHER_MINOR, takeWood(0)],
    ['wood another player gains', PIPE, OTHER_MINOR, takeWood(1)],
    ['an exchange its holder makes at any time', PIPE, OTHER_MINOR, exchangeWood],
    ['sheep its holder gains', REGISTRY, OTHER_MINOR, takeSheep],
    ['sheep its holder gains after undoing a longer action', REGISTRY, OTHER_MINOR, takeSheepAfterUndo],
    ['sheep its holder gains, undoes and gains again', REGISTRY, OTHER_MINOR, undoSheep],
    ['a major improvement action its holder takes', IMPROVEMENTS, OTHER_MINOR, buyMajor],
    ['a family growth its holder takes', BOOKS, OTHER_MINOR, growFamily],
    ['a family growth its holder takes', CRIB, OTHER_MINOR, growFamily],
    ['a family growth in the round its holder drew it', BIRTHSTONE, OTHER_MINOR, growFamilyAfterDraw],
    ['the first placement of the third person', SCHOOL, OTHER_MINOR, placeThirdPerson],
    ['a harvest that leaves a field with one good', CHANGEOVER, OTHER_MINOR, reapToOne],
  ])('stays out of sight of the opponent after %s: %s', (_when, card, other, play) => {
    const { session, holder } = play(card)
    expect(Object.keys(session.state.players[holder]!.cardStates[card]?.extraData ?? {})).not.toEqual([])
    const control = play(other)
    expect(seenBy(session, 1 - holder)).toEqual(seenBy(control.session, 1 - holder))
  })

  it('still reports what the card stores once it is played', () => {
    const { session } = then(holding('minorHand', OTHER_MINOR, (player, state) => {
      player.minorPlayed = [REGISTRY]
      stock(state, 'sheep-market', { sheep: 1 })
    }, 0, ['sheep-market']), session => turn(session, 0, 'sheep-market'))
    expect(readCardExtraData(session.state.players[0]!, REGISTRY, 'boardSheep')).toBe(2)
    expect(JSON.stringify(seenBy(session, 1))).toContain(REGISTRY)
  })
})
