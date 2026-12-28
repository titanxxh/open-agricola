import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { familySize, markAllWorkersUsed } from '../../shared/domain/player'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { setupMoorAudit } from './_helpers/moor-rules-audit'

const TWINS = 'H127_MotherOfTwins'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? (response.interaction.request.options ?? []).filter((option) => !option.disabled)
  : []

const growWithCards = ({ minors = [], occupations = [], acceptTwin, decline = [] }: {
  minors?: string[]
  occupations?: string[]
  acceptTwin: boolean
  decline?: string[]
}) => {
  const session = setupMoorAudit(3, 5)
  sessions.push(session)
  const state = session.state
  const owner = state.players[0]!
  revealRoundSpaces(state, 'wish-children')
  owner.minorPlayed = [...minors]
  owner.occupationPlayed = [...occupations]
  owner.houseType = 'wood'
  owner.roomTiles = [{ row: 0, col: 0 }, { row: 1, col: 0 }, { row: 2, col: 0 }, { row: 2, col: 1 }]
  owner.rooms = 4
  owner.farmTerrain = [{ row: 0, col: 3, kind: 'forest' }, { row: 0, col: 4, kind: 'forest' }]
  session.loadState(state)
  let response = session.takeAction(0, 'wish-children')
  let twinOffered = false
  const prompts: Record<string, number> = {}
  for (let step = 0; step < 14 && response.ok && response.interaction.stateId === 'wait'
    && response.interaction.playerIndex === 0 && !response.interaction.request.kind.startsWith('confirm-'); step += 1) {
    const list = options(response)
    const pass = list.find((option) => option.value === '__skip__' || option.value === '__pass__')
    const source = response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined
    if (source && decline.includes(source) && pass) {
      prompts[source] = (prompts[source] ?? 0) + 1
      response = session.resolveChoice(0, pass.value)
      continue
    }
    const twin = list.find((option) => option !== pass
      && (option.sourceCard === TWINS || response.interaction.stateId === 'wait' && response.interaction.sourceCard === TWINS))
    twinOffered ||= twin !== undefined
    const other = list.find((option) => option !== pass && option !== twin)
    const pick = twin && acceptTwin ? twin : other ?? pass
    expect(pick, JSON.stringify(response.interaction)).toBeDefined()
    response = session.resolveChoice(0, pick!.value)
  }
  expect(response.ok, response.error).toBe(true)
  return { response, twinOffered, prompts }
}

const guestsFrom = (response: SessionResponse, cardId: string) =>
  response.state.events.filter((event) => event.type === 'guest.granted' && event.sourceCardId === cardId).length

describe('Family Growth rewards ignore the Mother of Twins newborn', () => {
  it.each([true, false])('E113_Godmother gives one vegetable with H127, twin accepted=%s', (acceptTwin) => {
    const { response, twinOffered } = growWithCards({ occupations: ['E113_Godmother', TWINS], acceptTwin })
    const owner = response.state.players[0]!
    expect(twinOffered).toBe(true)
    expect(familySize(owner)).toBe(acceptTwin ? 4 : 3)
    expect(owner.resources.vegetable).toBe(1)
  })

  it('E113_Godmother gives one vegetable without H127', () => {
    const { response, twinOffered } = growWithCards({ occupations: ['E113_Godmother'], acceptTwin: false })
    expect(twinOffered).toBe(false)
    expect(response.state.players[0]!.resources.vegetable).toBe(1)
  })

  it.each([true, false])('M089_BirthingHouse and M103_ForestKindergarten pay once with H127, twin accepted=%s', (acceptTwin) => {
    const { response, twinOffered } = growWithCards({
      minors: ['M089_BirthingHouse', 'M103_ForestKindergarten'],
      occupations: [TWINS],
      acceptTwin,
    })
    const owner = response.state.players[0]!
    expect(twinOffered).toBe(true)
    expect(familySize(owner)).toBe(acceptTwin ? 4 : 3)
    expect(owner.resources).toMatchObject({ food: acceptTwin ? 19 : 23, fuel: 21 })
    expect(owner.cardStates.M089_BirthingHouse?.counters?.bonusVp).toBe(1)
  })

  it.each([true, false])('G100_Photographer scores one point with H127, twin accepted=%s', (acceptTwin) => {
    const { response, twinOffered } = growWithCards({ occupations: ['G100_Photographer', TWINS], acceptTwin })
    expect(twinOffered).toBe(true)
    expect(response.state.players[0]!.cardStates.G100_Photographer?.counters?.bonusVp).toBe(1)
  })

  it.each([true, false])('G091_RestlessFather offers one plow with H127, twin accepted=%s', (acceptTwin) => {
    const { twinOffered, prompts } = growWithCards({
      occupations: ['G091_RestlessFather', TWINS], acceptTwin, decline: ['G091_RestlessFather'],
    })
    expect(twinOffered).toBe(true)
    expect(prompts.G091_RestlessFather).toBe(1)
  })

  it.each([true, false])('CWA014_CatTongue grants one guest with H127, twin accepted=%s', (acceptTwin) => {
    const { response, twinOffered } = growWithCards({
      minors: ['CWA014_CatTongue'], occupations: [TWINS], acceptTwin, decline: ['CWA014_CatTongue'],
    })
    expect(twinOffered).toBe(true)
    expect(guestsFrom(response, 'CWA014_CatTongue')).toBe(1)
  })
})

describe('Family Growth rewards react to the Love Garden growth', () => {
  const loveGardenGrowth = (minors: string[], occupations: string[]) => {
    const session = setupMoorAudit(2, 8)
    sessions.push(session)
    const state = session.state
    const owner = state.players[0]!
    const other = state.players[1]!
    owner.minorPlayed = ['CFL020_LoveGarden', ...minors]
    owner.occupationPlayed = [...occupations]
    owner.rooms = 3
    owner.roomTiles.push({ row: 0, col: 0 })
    for (const [index, space] of ['wish-children', 'farm-expansion'].entries()) {
      state.actionSpaces.find((entry) => entry.id === space)!.takenBy = [{ playerId: other.id, workerId: other.workers[index]!.id }]
    }
    session.loadState(state)
    for (const player of session.state.players) markAllWorkersUsed(session.state, player)
    let response = session.performRoundEnd()
    const garden = options(response).find((option) => option.value === 'CFL020_LoveGarden')
    if (garden) response = session.resolveChoice(0, garden.value)
    expect(response.interaction.stateId === 'wait' && response.interaction.sourceCard, JSON.stringify(response.interaction)).toBe('CFL020_LoveGarden')
    for (let step = 0; step < 6 && response.ok && response.interaction.stateId === 'wait'
      && response.interaction.sourceCard === 'CFL020_LoveGarden'; step += 1) {
      const accept = options(response).find((option) => option.value !== '__skip__' && option.value !== '__pass__')
      if (!accept) break
      response = session.resolveChoice(0, accept.value)
    }
    expect(response.ok, response.error).toBe(true)
    expect(familySize(response.state.players[0]!)).toBe(3)
    return response
  }

  it('G100_Photographer scores after the Love Garden growth', () => {
    const response = loveGardenGrowth([], ['G100_Photographer'])
    expect(response.state.players[0]!.cardStates.G100_Photographer?.counters?.bonusVp).toBe(1)
  })

  it('G091_RestlessFather offers its plow after the Love Garden growth', () => {
    const response = loveGardenGrowth([], ['G091_RestlessFather'])
    const offered = response.interaction.stateId === 'wait' && (response.interaction.sourceCard === 'G091_RestlessFather'
      || options(response).some((option) => option.sourceCard === 'G091_RestlessFather' || option.value === 'G091_RestlessFather'))
    expect(offered, JSON.stringify(response.interaction)).toBe(true)
  })

  it('CWA014_CatTongue grants a guest after the Love Garden growth', () => {
    const response = loveGardenGrowth(['CWA014_CatTongue'], [])
    expect(guestsFrom(response, 'CWA014_CatTongue')).toBe(1)
  })
})
