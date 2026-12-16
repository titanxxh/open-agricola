import { describe, expect, it } from 'vitest'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { playMinor, playOccupation, sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'

const CONTRACTOR = 'CWM011_Contractor'
const ENGINEER = 'CWM017_Engineer'
const FOREST_WELL = 'D044_ForestWell'
const WELL = 'Major_Well'

const setup = (food: number, options: { major?: boolean, engineer?: boolean, stone?: number } = {}) => {
  const { major = false, engineer = false, stone = major ? 2 : 0 } = options
  const session = mixedSession(5, (state, owner) => {
    revealSpace(state, 'major-improvement')
    owner.occupationPlayed = [engineer ? ENGINEER : 'A098_StableArchitect']
    owner.occupationHand = [CONTRACTOR]
    owner.minorHand = major ? ['__test_placeholder__'] : [FOREST_WELL]
    Object.assign(owner.resources, { food: food + 1, stone, wood: major ? 1 : 0 })
  })
  confirmTurns(session, playOccupation(session, CONTRACTOR))
  confirmTurns(session, session.takeAction(1, 'day-laborer'))
  expect(session.state.players[0]!.resources.food).toBe(food)
  return session
}

describe('Contractor improvement payment', () => {
  it.each(['major-improvement', 'meeting-place'])('can buy Forest Well for its food and one substitute food on %s', space => {
    const session = setup(2)
    const result = space === 'meeting-place' ? playMinor(session, FOREST_WELL) : session.takeAction(0, space)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.minorPlayed).toContain(FOREST_WELL)
    expect(result.state.players[0]!.resources).toMatchObject({ food: 0, stone: 0 })
  })

  it.each([false, true])('buys the Well when one stone is missing, with Engineer %s', engineer => {
    const session = setup(engineer ? 0 : 1, { major: true, engineer })
    let result = session.takeAction(0, 'major-improvement')
    if (sessionOptions(result).some(option => option.value === WELL)) result = session.resolveChoice(0, WELL)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.improvements).toContain(WELL)
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 0, stone: 0, food: engineer ? 1 : 0 })
  })

  it('uses the Engineer food before choosing a minor and grants the stone bonus before payment', () => {
    const session = setup(1, { engineer: true })
    const result = session.takeAction(0, 'major-improvement')
    expect(result.state.players[0]!.minorPlayed).toContain(FOREST_WELL)
    expect(result.state.players[0]!.resources).toMatchObject({ food: 1, stone: 0 })
  })

  it('keeps the choice to pay the material or preserve it by spending food', () => {
    const session = setup(2, { stone: 1 })
    const options = sessionOptions(session.takeAction(0, 'major-improvement'))
    const payments = options.flatMap(option => option.effectPreview?.kind === 'payment' ? [option.effectPreview.resourcesPaid] : [])
    expect(payments).toEqual(expect.arrayContaining([
      expect.objectContaining({ stone: 1, food: 1 }), expect.objectContaining({ food: 2 }),
    ]))
  })

  it.each([
    { major: true, stone: 1, food: 3 },
    { major: false, stone: 0, food: 1 },
  ])('refuses to replace two materials or spend the printed food twice ($major)', ({ major, stone, food }) => {
    const session = setup(food, { major, stone })
    expect(session.getActionAvailability(0)['major-improvement']).toBe(false)
    expect(session.takeAction(0, 'major-improvement').ok).toBe(false)
    expect(session.state.players[0]!.resources).toMatchObject({ food, stone })
  })
})
