import assert from 'node:assert/strict'
import { describe, expect, it, onTestFinished } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { order as roundActionOrder } from './_helpers/audit/ae-negative-33-native'
import { confirmNext, getChoiceOptions } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'A003_PaperKnife'
const OWN = ['A116_WoodCutter', 'A117_WoodCarrier', 'A118_Treegardener', 'A119_FirewoodCollector']
const OTHER = ['B116_Shoreforester', 'C109_SchnappsDistiller', 'A110_Roughcaster']

function createTable(seed: number) {
  const session = createWorkSession({
    seed,
    configure(state) {
      state.round = 6
      state.roundActionOrder = [...roundActionOrder]
      const [p0, p1] = state.players
      Object.assign(p0!.resources, { wood: 2, clay: 2, reed: 1, food: 5 })
      p0!.occupationHand = [...OWN]
      p0!.minorHand = [CARD_ID]
      Object.assign(p1!.resources, { wood: 1, food: 5 })
      p1!.occupationHand = [...OTHER]
      p1!.minorHand = ['__test_placeholder__']
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

function reachSelection(session: GameSession, seat: number, spaceId: string): SessionResponse {
  let response = session.takeAction(seat, spaceId)
  for (let step = 0; step < 12; step++) {
    assert.equal(response.ok, true, response.error)
    const interaction = response.interaction
    assert.ok(interaction.stateId === 'wait', JSON.stringify(interaction))
    if (interaction.request.kind === 'selection' && interaction.sourceCard === CARD_ID) return response
    const options = getChoiceOptions(response)
    const next = options.find(o => o.value === CARD_ID || o.value === `minor:${CARD_ID}`)
      ?? options.find(o => o.value.startsWith('action-improvement-'))
      ?? options.find(o => o.effectPreview?.kind === 'payment')
      ?? options.find(o => !['__pass__', '__skip__'].includes(o.value))
    assert.ok(next, JSON.stringify(interaction))
    response = session.resolveChoice(interaction.playerIndex, next.value)
  }
  assert.fail('Paper Knife selection not reached')
}

function privatePick(response: SessionResponse, seat: number) {
  return response.state.players[seat]!.cardStates[CARD_ID]?.privateData?.pick as string | undefined
}

function commitAndDecline(session: GameSession, seat: number, cardIds: string[]) {
  const tick = session.state.rngTick ?? 0
  const rolled = session.commitSelectionChoice(seat, { cardIds })
  assert.equal(rolled.ok, true, rolled.error)
  expect(rolled.state.rngTick).toBe(tick + 1)
  const pick = privatePick(rolled, seat)
  assert.ok(pick && cardIds.includes(pick))
  return confirmNext(session, session.resolveChoice(seat, '__skip__'))
}

describe('A003_PaperKnife single play', () => {
  it('rolls once among the selection and seals undo', () => {
    const session = createTable(42)
    reachSelection(session, 0, 'meeting-place')
    const tick = session.state.rngTick ?? 0
    const selected = OWN.slice(1)
    const rolled = session.commitSelectionChoice(0, { cardIds: selected })
    assert.equal(rolled.ok, true, rolled.error)
    expect(rolled.state.rngTick).toBe(tick + 1)
    expect(selected).toContain(privatePick(rolled, 0))
    expect(session.undoStep()).toMatchObject({ ok: false, error: 'cannot undo past boundary' })
  })

  it('rolls again when a retained game still holds a pick from an earlier play', () => {
    const session = createTable(42)
    session.state.players[0]!.cardStates[CARD_ID] = { privateData: { pick: OWN[0] } }
    reachSelection(session, 0, 'meeting-place')
    const tick = session.state.rngTick ?? 0
    const selected = OWN.slice(1)
    const rolled = session.commitSelectionChoice(0, { cardIds: selected })
    assert.equal(rolled.ok, true, rolled.error)
    expect(rolled.state.rngTick).toBe(tick + 1)
    expect(selected).toContain(privatePick(rolled, 0))
    expect(session.undoStep()).toMatchObject({ ok: false, error: 'cannot undo past boundary' })
  })
})

describe('A003_PaperKnife played again by the same player', () => {
  it('rolls among the second selection after the card returns around the table', () => {
    const session = createTable(42)
    reachSelection(session, 0, 'meeting-place')
    const first = OWN.slice(0, 3)
    const tick = session.state.rngTick ?? 0
    const rolled = session.commitSelectionChoice(0, { cardIds: first })
    const firstPick = privatePick(rolled, 0)
    assert.ok(firstPick && first.includes(firstPick))
    confirmNext(session, session.resolveChoice(0, '__skip__'))
    expect(session.state.players[1]!.minorHand).toContain(CARD_ID)

    reachSelection(session, 1, 'major-improvement')
    commitAndDecline(session, 1, OTHER)
    expect(session.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(session.state.rngTick).toBe(tick + 2)

    reachSelection(session, 0, 'house-redevelopment')
    const second = OWN.filter(id => id !== firstPick)
    const again = session.commitSelectionChoice(0, { cardIds: second })
    assert.equal(again.ok, true, again.error)
    expect(again.state.rngTick).toBe(tick + 3)
    const secondPick = privatePick(again, 0)
    expect(second).toContain(secondPick)
    expect(session.undoStep()).toMatchObject({ ok: false, error: 'cannot undo past boundary' })

    const play = getChoiceOptions(again).find(o => o.sourceCard === CARD_ID && o.value !== '__skip__')
    assert.ok(play)
    const played = session.resolveChoice(0, play.value)
    assert.equal(played.ok, true, played.error)
    expect(played.state.players[0]!.occupationPlayed).toEqual([secondPick])
    expect(played.state.players[0]!.occupationHand).toContain(firstPick)
  })
})
