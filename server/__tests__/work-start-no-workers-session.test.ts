import { afterEach, describe, expect, it } from 'vitest'
import { getWorkersHeldOnCard, holdWorkersOnCard } from '../../shared/cards/helpers/card-held-workers'
import { pushToCardStack, setCardFlag } from '../../shared/cards/helpers/card-state'
import type { PlayerState } from '../../shared/contract/types'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { availableWorkers, markAllWorkersUsed, setActiveWorkerCount } from '../../shared/domain/player'
import { GameSession } from '../game/authoritative-session'
import { confirmTurns } from './_helpers/classic-fl'
import { chooseSupplyWorkerTurn } from './_helpers/supply-worker-turn'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { createWorkSession } from './_helpers/session-fixtures'

const HONEYMOON = 'CWM090_Honeymoon'
const GUEST_ROOM = 'E022_GuestRoom'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function honeymoonSolo(configure?: (player: PlayerState) => void) {
  const session = createWorkSession({
    options: { playerCount: 1 },
    configure: state => {
      state.round = 13
      const player = state.players[0]!
      player.minorPlayed = [HONEYMOON]
      player.resources.food = 20
      configure?.(player)
      markAllWorkersUsed(state, player)
    },
  })
  sessions.push(session)
  return session
}

function restore(session: GameSession) {
  const checkpoint = JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))
  const restored = new GameSession(rehydrateState(checkpoint))
  sessions.push(restored)
  return restored
}

describe('work phase without any placements', () => {
  it('completes round 14 in solo when Honeymoon holds both family members', () => {
    const session = honeymoonSolo()
    const result = session.performRoundEnd()
    expect(result.ok, result.error).toBe(true)
    expect(result.state.round).toBe(14)
    const events = result.state.events.filter(event => event.round === 14)
    expect(events.some(event => event.type === 'worker.placed')).toBe(false)
    expect(events.filter(event => event.type === 'work.started' || event.type === 'work.ended')
      .map(event => event.type)).toEqual(['work.started', 'work.ended'])
    expect(getWorkersHeldOnCard(result.state.players[0]!, HONEYMOON)).toEqual([])
    expect(result.state.players[0]!.resources.food).toBe(8)
    expect(result.state.gameOver).toBe(true)
  })

  it('runs return-home and harvest after the player accepts a preparation choice to hold the family', () => {
    const cardId = 'CUSTOM_HoldFamily'
    const session = createWorkSession({
      options: { playerCount: 1 },
      customCards: [{ cardType: 'minor', cardJson: { id: cardId, name: 'Hold family', deck: 'CUSTOM', number: 0, desc: [] } }],
      cardImpls: { [cardId]: { effect: {
        id: cardId,
        stageEligibility: { onEndPreparation: state => state.round === 4 },
        onEndPreparation: (state, player) => ({
          type: 'leaf', actionId: 'special-effect', sourceCard: cardId, optional: true,
          params: { kind: 'set-extra-data', key: 'heldWorkerIds', value: availableWorkers(state, player).map(worker => worker.id) },
        }),
      } } },
      configure: state => {
        state.round = 3
        const player = state.players[0]!
        player.minorPlayed = [cardId]
        player.resources.food = 10
        markAllWorkersUsed(state, player)
      },
    })
    sessions.push(session)
    const offer = session.performRoundEnd()
    expect(offer.interaction).toMatchObject({ stateId: 'wait', sourceCard: cardId })
    const nextRound = resolveNonSkipChoice(session, offer)
    expect(nextRound.state.round).toBe(5)
    expect(nextRound.state.players[0]!.resources.food).toBe(4)
    expect(getWorkersHeldOnCard(nextRound.state.players[0]!, cardId)).toEqual([])
    expect(nextRound.state.events.filter(event => event.round === 4 && event.type === 'worker.placed')).toHaveLength(0)
    expect(nextRound.state.events.filter(event => event.round === 4 && event.type === 'work.ended')).toHaveLength(1)
    expect(confirmTurns(session, session.takeAction(0, 'forest')).ok).toBe(true)
  })

  it('finishes after the last family member places during preparation', () => {
    const nightworker = 'C125_Nightworker'
    const session = honeymoonSolo(player => {
      setActiveWorkerCount(player, 3)
      player.occupationPlayed.push(nightworker)
    })
    const offer = session.performRoundEnd()
    expect(offer.interaction).toMatchObject({ stateId: 'wait', sourceCard: nightworker })
    const target = resolveNonSkipChoice(session, offer)
    expect(target.interaction).toMatchObject({ stateId: 'wait', request: {
      kind: 'choice', options: expect.arrayContaining([expect.objectContaining({ value: 'forest' })]),
    } })
    const result = confirmTurns(session, session.resolveChoice(0, 'forest'))
    const events = result.state.events.filter(event => event.round === 14)
    expect(events.filter(event => event.type === 'worker.placed' || event.type === 'work.started' || event.type === 'work.ended')
      .map(event => event.type)).toEqual(['worker.placed', 'work.started', 'work.ended'])
    expect(result.state.gameOver).toBe(true)
  })

  it('leaves a saved idle work phase intact until the existing round-end command settles it', () => {
    const old = createWorkSession({
      options: { playerCount: 1 },
      configure: state => {
        state.round = 14
        const player = state.players[0]!
        player.minorPlayed = [HONEYMOON]
        player.resources.food = 6
        holdWorkersOnCard(player, HONEYMOON, ['1', '2'])
      },
    })
    sessions.push(old)
    const restored = restore(old)
    expect(restored.getState().state.events).toEqual(old.state.events)
    expect(restored.getState().interaction.stateId).toBe('idle')

    const result = restored.performRoundEnd()
    expect(result.ok, result.error).toBe(true)
    expect(result.state.gameOver).toBe(true)
    expect(result.state.players[0]!.resources.food).toBe(0)
    expect(result.state.events.filter(event => event.type === 'work.ended' && event.round === 14)).toHaveLength(1)
  })

  it('restores and plays a pending extra turn even when the full family is held', () => {
    const session = honeymoonSolo(player => {
      player.minorPlayed.push(GUEST_ROOM)
      pushToCardStack(player, GUEST_ROOM, ['food'])
      setCardFlag(player, GUEST_ROOM, true)
    })
    const offer = session.performRoundEnd()
    expect(offer.state.round).toBe(14)
    expect(offer.interaction).toMatchObject({ stateId: 'wait', sourceCard: GUEST_ROOM })
    expect(getWorkersHeldOnCard(offer.state.players[0]!, HONEYMOON)).toEqual(['1', '2'])
    const restored = restore(session)
    expect(restored.getState().interaction).toMatchObject({ stateId: 'wait', sourceCard: GUEST_ROOM })
    expect(restored.state.events).toEqual(offer.state.events)
    chooseSupplyWorkerTurn(restored, GUEST_ROOM)
    const finished = confirmTurns(restored, restored.resolveChoice(0, 'forest'))
    expect(finished.state.gameOver).toBe(true)
    expect(finished.state.events.filter(event => event.type === 'worker.placed' && event.round === 14)).toEqual([
      expect.objectContaining({ spaceId: 'forest', sourceCardId: GUEST_ROOM }),
    ])
  })
})
