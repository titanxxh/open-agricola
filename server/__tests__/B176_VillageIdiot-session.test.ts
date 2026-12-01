import { describe, expect, it } from 'vitest'
import { playOccupationAction } from '../../shared/actions/effects/occupation'
import type { ActionExecutionContext } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { bonusScore, choose, playOccupation } from './_helpers/card-play-lifecycle'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { assertRejectedUnchanged, confirmNext } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'B176_VillageIdiot'
const LANTERN = 'C035_LanternHouse'
const otherOccupations = ['A174_MasterHora', 'D172_PutcherMaker']

const setup = () => createWorkSession({ options: { playerCount: 5 } })

describe('B176 Village Idiot', () => {
  it.each([5, 6])('discards the remaining occupation hand when played in a %i-player game', (playerCount) => {
    const session = createWorkSession({
      seed: 176,
      options: { playerCount },
      configure: state => {
        state.players[0]!.occupationHand = [CARD_ID, ...otherOccupations]
        state.players[0]!.resources.food = 4
      },
    })

    const response = playOccupation(session, CARD_ID)
    expect(response.state.players).toHaveLength(playerCount)
    expect(response.state.players[0]!.occupationPlayed).toEqual([CARD_ID])
    expect(response.state.players[0]!.occupationHand).toEqual([])
    expect(response.state.players[0]!.resources.food).toBe(4)
    expect(response.privateEvents).toContainEqual(expect.objectContaining({
      type: 'private.handChanged', reason: 'card-effect', sourceCard: CARD_ID, cardIds: otherOccupations,
    }))
    expect(response.state.log.some((entry) => JSON.stringify(entry.params).includes(CARD_ID))).toBe(true)
  })

  it('keeps protected occupations unplayable in hand and counts them for Lantern House at scoring', () => {
    const session = createWorkSession({
      options: { playerCount: 5 },
      configure: state => {
        state.round = 14
        const owner = state.players[0]!
        owner.occupationHand = [CARD_ID, ...otherOccupations]
        owner.minorPlayed = [LANTERN]
        owner.minorHand = ['B004_WoodPile']
        for (const player of state.players) {
          player.resources.food = 10
          if (player !== owner) markAllWorkersUsed(state, player)
        }
      },
    })

    expect(session.getActionAvailability(0)['lessons-56-variable']).toBe(true)
    const played = playOccupation(session, CARD_ID)
    expect(played.state.players[0]!.occupationPlayed).toEqual([CARD_ID])
    expect(played.state.players[0]!.occupationHand).toEqual(otherOccupations)
    expect(played.privateEvents ?? []).not.toContainEqual(expect.objectContaining({
      type: 'private.handChanged', reason: 'card-effect', sourceCard: CARD_ID,
    }))

    if (played.interaction.stateId === 'wait') confirmNext(session, played)
    expect(session.getActionAvailability(0)['lessons-56-variable']).toBe(false)
    assertRejectedUnchanged(session, () => session.takeAction(0, 'lessons-56-variable'))
    const lastAction = session.takeAction(0, 'day-laborer')
    const scored = autoAdvanceRoundEnd(session, { initialResponse: lastAction })
    expect(scored.state.gameOver).toBe(true)
    expect(bonusScore(scored, LANTERN)).toBe(-3)
  })

  it('cannot be played when the player already has another occupation', () => {
    const session = setup()
    const state = session.getState().state
    const player = state.players[0]!
    player.occupationPlayed = ['A174_MasterHora']
    player.occupationHand = [CARD_ID]
    player.resources.food = 2
    session.loadState(state)

    const resp = session.takeAction(0, 'lessons-56-variable')

    expect(resp.interaction.stateId).toBe('wait')
    const options = resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'choice'
      ? resp.interaction.request.options
      : []
    expect(options.some((option) => option.value === CARD_ID)).toBe(false)
  })

  it('blocks later ordinary occupation choices after it is played', () => {
    const session = setup()
    const state = session.getState().state
    const player = state.players[0]!
    player.occupationPlayed = [CARD_ID]
    player.occupationHand = ['A174_MasterHora']
    player.resources.food = 2
    session.loadState(state)

    const resp = session.takeAction(0, 'lessons-56-variable')

    const options = resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'choice'
      ? resp.interaction.request.options
      : []
    expect(options.some((option) => option.value === 'A174_MasterHora')).toBe(false)
    expect(resp.state.players[0]!.occupationPlayed).toEqual([CARD_ID])
    expect(resp.state.players[0]!.occupationHand).toContain('A174_MasterHora')
  })

  it('blocks card-effect free occupation paths after it is played', () => {
    const session = setup()
    const state = session.getState().state
    const player = state.players[0]!
    player.occupationPlayed = [CARD_ID]
    player.occupationHand = ['A174_MasterHora']
    player.resources.food = 0
    session.loadState(state)

    const result = session.withCtx(() => playOccupationAction.execute!({
      state,
      player,
      space: { id: 'lessons' },
      sourceCard: 'A097_Freshman',
      params: { exactCost: {} },
      actionContext: { trueAction: false },
    } as unknown as ActionExecutionContext))

    expect(result.type).toBe('fail')
    expect(player.occupationPlayed).toEqual([CARD_ID])
    expect(player.occupationHand).toContain('A174_MasterHora')
  })

  it.each(['meeting-place', 'major-improvement'])('vetoes an occupation-granting minor while leaving an ordinary minor playable at %s', (space) => {
    const danceFloor = 'D025_WitchesDanceFloor'
    const woodPile = 'B004_WoodPile'
    const session = createWorkSession({ seed: 176, options: { playerCount: 5 }, configure(state) {
      state.players[0]!.occupationPlayed = [CARD_ID]
      state.round = 7
      state.players[0]!.minorHand = [danceFloor, woodPile, 'B007_Wage']
    } })
    try {
      const availability = session.getCardAvailability(0)
      expect(availability[`minor:${danceFloor}`]).toBe(false)
      expect(availability[`minor:${woodPile}`]).toBe(true)
      let response = session.takeAction(0, space)
      const branch = response.interaction.request.options?.find(option => option.value.startsWith('action-improvement-'))
      if (branch) response = choose(session, response, branch.value)
      const values = response.interaction.request.options?.map(option => option.value)
      expect(values).toContain(woodPile)
      expect(values).not.toContain(danceFloor)
      assertRejectedUnchanged(session, () => session.resolveChoice(0, danceFloor))
      const bought = choose(session, session.getState(), woodPile)
      expect(bought.state.players[1]!.minorHand).toContain(woodPile)
      expect(bought.state.players[0]!.minorHand).toContain(danceFloor)
    } finally {
      session.dispose()
    }
  })

  it('rewards the owner when an opponent uses Meeting Place', () => {
    const session = setup()
    const state = session.getState().state
    state.currentPlayerIndex = 1
    const owner = state.players[0]!
    const opponent = state.players[1]!
    owner.occupationPlayed = [CARD_ID]
    owner.resources.wood = 0
    owner.resources.food = 0
    opponent.minorHand = ['__test_placeholder__']
    session.loadState(state)

    const resp = session.takeAction(1, 'meeting-place')

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.resources.wood).toBe(1)
    expect(resp.state.players[0]!.resources.food).toBe(1)
  })

  it('does not reward owner use or non-Meeting Place spaces', () => {
    const ownerSession = setup()
    let state = ownerSession.getState().state
    state.currentPlayerIndex = 0
    state.players[0]!.occupationPlayed = [CARD_ID]
    state.players[0]!.resources.wood = 0
    state.players[0]!.resources.food = 0
    ownerSession.loadState(state)

    const ownResp = ownerSession.takeAction(0, 'meeting-place')
    expect(ownResp.ok).toBe(true)
    expect(ownResp.state.players[0]!.resources.wood).toBe(0)
    expect(ownResp.state.players[0]!.resources.food).toBe(0)

    const otherSession = setup()
    state = otherSession.getState().state
    state.currentPlayerIndex = 1
    state.players[0]!.occupationPlayed = [CARD_ID]
    state.players[0]!.resources.wood = 0
    state.players[0]!.resources.food = 0
    otherSession.loadState(state)

    const otherResp = otherSession.takeAction(1, 'day-laborer')
    expect(otherResp.ok).toBe(true)
    expect(otherResp.state.players[0]!.resources.wood).toBe(0)
    expect(otherResp.state.players[0]!.resources.food).toBe(0)
  })
})
