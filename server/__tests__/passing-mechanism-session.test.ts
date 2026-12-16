import { describe, expect, it } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { confirmNextPlayer } from './_helpers/pending-confirms'
import { revealRoundSpaces } from './_helpers/session-fixtures'

import '../../shared/cards/A/A001_Shelter'
import '../../shared/cards/C/C001_Overhaul'

function setupPassingSession(opts: {
  playerCount?: number
  startPlayerIndex?: number
  buyerMinorHand?: string[]
} = {}) {
  const playerCount = opts.playerCount ?? 2
  const startIdx = opts.startPlayerIndex ?? 0
  const session = playerCount === 2
    ? new GameSession(42)
    : new GameSession(undefined, undefined, { playerCount })
  const state = session.getState().state
  state.players = state.players.slice(0, playerCount)
  state.currentPlayerIndex = startIdx
  state.round = 1
  for (let i = 0; i < playerCount; i++) {
    state.players[i]!.minorHand =
      i === startIdx ? (opts.buyerMinorHand ?? ['__test_placeholder__']) : ['__test_placeholder__']
    state.players[i]!.occupationHand = ['__test_placeholder__']
  }
  revealRoundSpaces(state, 'major-improvement')
  session.loadState(state)
  return { session, state }
}

const buyMinor = (
  session: GameSession,
  playerIndex: number,
  response: ReturnType<GameSession['takeAction']> | ReturnType<GameSession['getState']>,
  cardId: string,
) => {
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait') return response
  let cardPrompt = response
  const directOption = cardPrompt.interaction.request.options?.find((option) => option.value === cardId)
  if (!directOption) {
    const improvementOption = cardPrompt.interaction.request.options?.find((option) => option.value.startsWith('action-improvement-'))
    expect(improvementOption).toBeDefined()
    cardPrompt = session.resolveChoice(playerIndex, improvementOption!.value)
    expect(cardPrompt.ok).toBe(true)
    if (cardPrompt.interaction.stateId !== 'wait') return cardPrompt
    if (!cardPrompt.interaction.request.options?.some((option) => option.value === cardId)) {
      return cardPrompt
    }
  }
  const cardOption = cardPrompt.interaction.request.options?.find((option) => option.value === cardId)
  expect(cardOption).toBeDefined()
  return session.resolveChoice(playerIndex, cardOption!.value)
}

describe('passing-mechanism: basic pass to next', () => {
  it('passing 卡购买后 next.minorHand 含且 buyer.minorPlayed 不含；emit card.passed 而非 card.played；totalMinorBuilt 不变', () => {
    const { session } = setupPassingSession({ buyerMinorHand: ['A001_Shelter'] })

    let resp = session.takeAction(0, 'meeting-place')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')

    resp = buyMinor(session, 0, resp, 'A001_Shelter')
    expect(resp.ok).toBe(true)

    const after = resp.state
    expect(after.players[1]!.minorHand).toContain('A001_Shelter')
    expect(after.players[0]!.minorPlayed).not.toContain('A001_Shelter')
    expect(after.players[0]!.stats.totalMinorBuilt).toBe(0)

    const passedEvents = after.events.filter((e) => e.type === 'card.passed')
    expect(passedEvents).toHaveLength(1)
    expect(passedEvents[0]).toMatchObject({
      type: 'card.passed',
      cardId: 'A001_Shelter',
      fromPlayerId: after.players[0]!.id,
      toPlayerId: after.players[1]!.id,
      sourceActionId: 'improvement',
      sourceCardId: 'A001_Shelter',
    })

    const playedForA1 = after.events.filter(
      (e) => e.type === 'card.played' && (e as { cardId: string }).cardId === 'A001_Shelter',
    )
    expect(playedForA1).toHaveLength(0)
  })
})

describe('passing-mechanism: cycle and wrap', () => {
  it('2 人轮转 2 圈：每次 buy 都 pass；stats 始终为 0；events 共 2 个 card.passed', () => {
    const { session } = setupPassingSession({ buyerMinorHand: ['A001_Shelter'] })

    let resp = session.takeAction(0, 'meeting-place')
    expect(resp.ok).toBe(true)
    resp = buyMinor(session, 0, resp, 'A001_Shelter')
    expect(resp.ok).toBe(true)
    expect(resp.state.players[1]!.minorHand).toContain('A001_Shelter')

    resp = confirmNextPlayer(session)
    expect(resp.ok).toBe(true)
    expect(resp.state.currentPlayerIndex).toBe(1)

    resp = session.takeAction(1, 'major-improvement')
    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.minorHand).toContain('A001_Shelter')
    expect(resp.state.players[0]!.stats.totalMinorBuilt).toBe(0)
    expect(resp.state.players[1]!.stats.totalMinorBuilt).toBe(0)

    const passedEvents = resp.state.events.filter((e) => e.type === 'card.passed')
    expect(passedEvents).toHaveLength(2)
  })

  it('3 人 wrap：座次最后一位买 → 第一位接收', () => {
    const { session } = setupPassingSession({
      playerCount: 3,
      startPlayerIndex: 2,
      buyerMinorHand: ['A001_Shelter'],
    })

    let resp = session.takeAction(2, 'meeting-place')
    expect(resp.ok).toBe(true)
    resp = buyMinor(session, 2, resp, 'A001_Shelter')
    expect(resp.ok).toBe(true)

    expect(resp.state.players[0]!.minorHand).toContain('A001_Shelter')
    expect(resp.state.players[2]!.minorPlayed).not.toContain('A001_Shelter')
  })
})

describe('passing-mechanism: undo', () => {
  it('undoAction 后 buyer.minorHand 恢复 / next.minorHand 不含 / events 移除 card.passed', () => {
    const { session, state } = setupPassingSession({ buyerMinorHand: ['A001_Shelter'] })
    const woodBefore = state.players[0]!.resources.wood ?? 0

    session.takeAction(0, 'meeting-place')
    let resp = buyMinor(session, 0, session.getState(), 'A001_Shelter')
    expect(resp.ok).toBe(true)
    expect(resp.state.players[1]!.minorHand).toContain('A001_Shelter')

    resp = session.undoAction()
    expect(resp.ok).toBe(true)

    expect(resp.state.players[0]!.minorHand).toContain('A001_Shelter')
    expect(resp.state.players[1]!.minorHand).not.toContain('A001_Shelter')
    expect(resp.state.players[0]!.resources.wood ?? 0).toBe(woodBefore)

    const passedActive = resp.state.events.filter((e) => e.type === 'card.passed')
    expect(passedActive).toHaveLength(0)
  })
})

describe('passing-mechanism: receiver behavior', () => {
  it('receiver 不选 passing 卡时卡仍留 minorHand', () => {
    const { session } = setupPassingSession({ buyerMinorHand: ['A001_Shelter'] })

    session.takeAction(0, 'meeting-place')
    let resp = buyMinor(session, 0, session.getState(), 'A001_Shelter')
    expect(resp.ok).toBe(true)
    expect(resp.state.players[1]!.minorHand).toContain('A001_Shelter')

    resp = confirmNextPlayer(session)
    expect(resp.ok).toBe(true)
    expect(resp.state.currentPlayerIndex).toBe(1)

    resp = session.takeAction(1, 'forest')
    expect(resp.ok).toBe(true)

    expect(session.getState().state.players[1]!.minorHand).toContain('A001_Shelter')
  })

  it('prerequisite 不满足时 receiver 的 minor candidate 不含该卡', () => {
    const { session, state } = setupPassingSession({ buyerMinorHand: ['C001_Overhaul'] })
    state.players[0]!.occupationPlayed = ['__test_occ_a__', '__test_occ_b__']
    state.players[0]!.resources.wood = 1
    state.players[1]!.resources.clay = 2
    session.loadState(state)

    session.takeAction(0, 'meeting-place')
    let resp = buyMinor(session, 0, session.getState(), 'C001_Overhaul')
    expect(resp.ok).toBe(true)
    expect(resp.state.players[1]!.minorHand).toContain('C001_Overhaul')

    resp = confirmNextPlayer(session)
    expect(resp.ok).toBe(true)
    expect(resp.state.currentPlayerIndex).toBe(1)

    resp = session.takeAction(1, 'major-improvement')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    const options = (resp.interaction.request.options ?? []).map((o: { value: string }) => o.value)
    expect(options).not.toContain('C001_Overhaul')
    expect(session.getState().state.players[1]!.minorHand).toContain('C001_Overhaul')
  })
})
