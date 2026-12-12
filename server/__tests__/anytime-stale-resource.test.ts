import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { assertRejectedUnchanged, getChoiceOptions } from './_helpers/session-assertions'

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
