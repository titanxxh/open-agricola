import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { setWorkersAtHome } from '../../shared/domain/player'
import type { GameSession } from '../game/authoritative-session'
import { bonusScore, playImprovement } from './_helpers/card-play-lifecycle'
import { assertRejectedUnchanged, confirmNext, getChoiceOptions } from './_helpers/session-assertions'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { createWorkSession } from './_helpers/session-fixtures'

const LANTERN = 'CFL019_LanternWonder'
const SCHOOL = 'CWM112_VillageSchool'
const OTHER_MINOR = 'A054_Credit'
const OCCUPATIONS = ['A119_FirewoodCollector', 'A131_CraftTeacher']

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(configure?: (state: GameState) => void) {
  const session = createWorkSession({
    seed: 6019,
    configure: state => {
      state.round = 14
      for (const player of state.players) {
        player.resources.food = 8
        setWorkersAtHome(state, player, 1)
      }
      state.players[0]!.minorHand = [LANTERN, OTHER_MINOR]
      state.players[0]!.occupationHand = [...OCCUPATIONS]
      configure?.(state)
    },
  })
  sessions.push(session)
  return session
}

describe('CFL019 Lantern Wonder', () => {
  it('scores eight printed points and deducts one for each of the three remaining hand cards', () => {
    const session = setup()
    const bought = playImprovement(session, LANTERN, 'meeting-place')
    expect(bought.state.players[0]!.minorHand).toEqual([OTHER_MINOR])
    expect(bought.state.players[0]!.occupationHand).toEqual(OCCUPATIONS)
    expect(bought.state.log).toContainEqual(expect.objectContaining({
      key: 'log.playMinorImprovement', params: expect.objectContaining({ improvements: LANTERN }),
    }))
    confirmNext(session, bought)
    const final = autoAdvanceRoundEnd(session, { initialResponse: session.takeAction(1, 'day-laborer') })
    expect(final.interaction.stateId).toBe('gameover')
    expect(final.scores[0]!.categories.find(category => category.key === 'cards')?.entries)
      .toContainEqual(expect.objectContaining({ cardId: LANTERN, score: 8 }))
    expect(bonusScore(final, LANTERN)).toBe(-3)
  })

  it('pays the full price for a fireplace while Lantern Wonder and Village School are in play', () => {
    const session = setup(state => {
      const player = state.players[0]!
      player.minorPlayed = [SCHOOL, LANTERN]
      player.occupationPlayed = ['A125_Priest']
      player.minorHand = [OTHER_MINOR]
      player.resources.clay = 2
    })
    const bought = playImprovement(session, 'Major_Fireplace1')
    expect(bought.interaction.request.kind).toBe('confirm-next-player')
    expect(bought.state.players[0]!.improvements).toContain('Major_Fireplace1')
    expect(bought.state.players[0]!.resources.clay).toBe(0)
    expect(bought.state.players[0]!.minorHand).toEqual([OTHER_MINOR])
    expect(bought.state.players[0]!.occupationHand).toEqual(OCCUPATIONS)
  })

  it('excludes Lantern Wonder from the minor choices after an occupation has been played', () => {
    const session = setup(state => {
      state.players[0]!.occupationPlayed = ['A125_Priest']
      state.players[0]!.minorHand.push('CFL005_Brabant')
    })
    const meeting = session.takeAction(0, 'meeting-place')
    expect(meeting.ok, meeting.error).toBe(true)
    const branch = getChoiceOptions(meeting).find(option => option.value.startsWith('action-improvement-'))
    const choices = branch ? session.resolveChoice(0, branch.value) : meeting
    expect(choices.ok, choices.error).toBe(true)
    const candidates = getChoiceOptions(choices).map(option => option.value)
    expect(candidates).toContain(OTHER_MINOR)
    expect(candidates).not.toContain(LANTERN)
    expect(choices.state.players[0]!.minorHand).toContain(LANTERN)
    assertRejectedUnchanged(session, () => session.resolveChoice(0, LANTERN))
  })

  it('keeps hand cards out of scoring when Lantern Wonder stays in hand', () => {
    const session = setup()
    confirmNext(session, session.takeAction(0, 'forest'))
    const final = autoAdvanceRoundEnd(session, { initialResponse: session.takeAction(1, 'day-laborer') })
    expect(final.interaction.stateId).toBe('gameover')
    expect(final.state.players[0]!.minorHand).toEqual([LANTERN, OTHER_MINOR])
    expect(bonusScore(final, LANTERN)).toBe(0)
  })
})
