import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { familySize } from '../../shared/domain/player'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { setupMoorAudit } from './_helpers/moor-rules-audit'

const TWINS = 'H127_MotherOfTwins'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? (response.interaction.request.options ?? []).filter((option) => !option.disabled)
  : []

const growWithCards = ({ minors = [], occupations = [], acceptTwin }: {
  minors?: string[]
  occupations?: string[]
  acceptTwin: boolean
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
  for (let step = 0; step < 14 && response.ok && response.interaction.stateId === 'wait'
    && response.interaction.playerIndex === 0 && !response.interaction.request.kind.startsWith('confirm-'); step += 1) {
    const list = options(response)
    const pass = list.find((option) => option.value === '__skip__' || option.value === '__pass__')
    const twin = list.find((option) => option !== pass
      && (option.sourceCard === TWINS || response.interaction.stateId === 'wait' && response.interaction.sourceCard === TWINS))
    twinOffered ||= twin !== undefined
    const other = list.find((option) => option !== pass && option !== twin)
    const pick = twin && acceptTwin ? twin : other ?? pass
    expect(pick, JSON.stringify(response.interaction)).toBeDefined()
    response = session.resolveChoice(0, pick!.value)
  }
  expect(response.ok, response.error).toBe(true)
  return { response, twinOffered }
}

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
})
