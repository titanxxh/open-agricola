import { afterEach, describe, expect, it } from 'vitest'
import { setCardFlag } from '../../shared/cards/helpers/card-state'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed, setWorkersAtHome } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import { createWorkSession } from './_helpers/session-fixtures'
import { withManualReactionOrder } from './_helpers/trigger-select'

const PAWNBROKER = 'CWM039_Pawnbroker'
const PLEDGE_ACTION = `${PAWNBROKER}-pledge`
const FIREPLACE = 'Major_Fireplace1'
const WELL = 'Major_Well'
const ZERO_VP_MINOR = 'A076_Cob'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const EMPTY = { wood: 0, clay: 0, reed: 0, stone: 0, food: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0 }

const own = (state: GameState, player: PlayerState, majors: string[]) => {
  for (const id of majors) takeMajorImprovementFromSupply(state, id)
  player.improvements = [...majors]
}
const pledge = (player: PlayerState, cardId: string, sourceCardId = PAWNBROKER) => {
  player.cardStates[cardId] = { ...(player.cardStates[cardId] ?? {}), pledge: { sourceCardId } }
}

function setup(configure: (state: GameState) => void, { seed = 3901, round = 5, moor = false } = {}) {
  const options = moor ? { playerCount: 2, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true } : { playerCount: 2 }
  const session = createWorkSession({ seed, options, configure: state => {
    state.round = round
    state.currentPlayerIndex = 0
    for (const player of state.players) {
      Object.assign(player.resources, EMPTY)
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
      player.cardStates = {}
    }
    configure(state)
  } })
  sessions.push(session)
  return session
}

const cardEntry = (response: SessionResponse, cardId: string, playerIndex = 0) =>
  response.scores?.[playerIndex]?.categories.find(category => category.key === 'cards')?.entries
    .find(entry => entry.type === 'card' && entry.cardId === cardId)
const bonusEntries = (response: SessionResponse, cardId: string, playerIndex = 0) =>
  response.scores?.[playerIndex]?.categories.find(category => category.key === 'cardBonusVp')?.entries
    .filter(entry => entry.cardId === cardId) ?? []
const pledgeOptionFor = (response: SessionResponse, cardId: string) =>
  sessionOptions(response).find(option => option.labelParams?.card === `{card:${cardId}}`)
const anytimeIds = (response: SessionResponse) => response.interaction.anytimeActions?.map(action => action.id) ?? []

describe('CWM039_Pawnbroker', () => {
  it('S1 pledges printed points for 3 food each, scores the improvement 0 and shows the pledge to everyone', () => {
    const session = setup(state => {
      const p0 = state.players[0]!
      p0.occupationPlayed = [PAWNBROKER]
      own(state, p0, [FIREPLACE, WELL])
      p0.minorPlayed = [ZERO_VP_MINOR]
      own(state, state.players[1]!, ['Major_ClayOven'])
    })
    const before = session.getState()
    expect(cardEntry(before, WELL)).toMatchObject({ score: 4 })
    expect(anytimeIds(before)).toContain(PLEDGE_ACTION)

    const menu = session.takeAnytimeAction(0, PLEDGE_ACTION)
    expect(menu.ok, menu.error).toBe(true)
    expect(sessionOptions(menu).map(option => option.labelParams)).toEqual([
      { card: `{card:${FIREPLACE}}`, vp: 1, food: 3 },
      { card: `{card:${WELL}}`, vp: 4, food: 12 },
    ])
    expect(sessionOptions(menu).map(option => option.labelKey)).toEqual(['ui.pledgeImprovementOption', 'ui.pledgeImprovementOption'])

    const pledged = session.resolveChoice(0, pledgeOptionFor(menu, WELL)!.value)
    expect(pledged.ok, pledged.error).toBe(true)
    const p0 = pledged.state.players[0]!
    expect(p0.resources.food).toBe(12)
    expect(p0.improvements).toEqual([FIREPLACE, WELL])
    expect(p0.cardStates[WELL]?.pledge).toEqual({ sourceCardId: PAWNBROKER })
    expect(Object.keys(p0.cardStates).filter(id => p0.cardStates[id]?.pledge)).toEqual([WELL])
    expect(cardEntry(pledged, WELL)).toEqual({ type: 'card', cardId: WELL, cardType: 'major', score: 0, pledgedBy: PAWNBROKER })
    expect(cardEntry(pledged, FIREPLACE)).toMatchObject({ score: 1 })
    expect(bonusEntries(pledged, PAWNBROKER)).toEqual([])
    expect(pledged.scores![0]!.total).toBe(before.scores![0]!.total - 4)
    const logKeys = pledged.state.log.map(entry => entry.key)
    const pledgeLog = pledged.state.log.find(entry => entry.key === 'log.cardPledged')
    expect(pledgeLog?.params).toMatchObject({ cardId: WELL, sourceCardId: PAWNBROKER })
    expect(logKeys.indexOf('log.cardPledged')).toBeGreaterThanOrEqual(0)
    for (const viewer of [pledged.state.players[0]!.id, pledged.state.players[1]!.id]) {
      expect(session.buildSyncPayload(pledged, [viewer]).state.players[0]!.cardStatePresentation[WELL]?.pledge)
        .toEqual({ sourceCardId: PAWNBROKER })
    }

    const single = session.takeAnytimeAction(0, PLEDGE_ACTION)
    expect(single.ok, single.error).toBe(true)
    expect(single.interaction.stateId).not.toBe('wait')
    expect(single.state.players[0]!.resources.food).toBe(15)
    expect(cardEntry(single, FIREPLACE)).toMatchObject({ score: 0, pledgedBy: PAWNBROKER })
    expect(single.state.players[1]!.cardStates.Major_ClayOven).toBeUndefined()

    expect(anytimeIds(single)).not.toContain(PLEDGE_ACTION)
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, PLEDGE_ACTION))
  })

  it('S1 negative: without the Pawnbroker there is no pledge action', () => {
    const session = setup(state => own(state, state.players[0]!, [WELL]))
    expect(anytimeIds(session.getState())).not.toContain(PLEDGE_ACTION)
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, PLEDGE_ACTION))
  })

  it('S2 can pledge in the window before final scoring', () => {
    const session = setup(state => {
      for (const player of state.players) {
        player.resources.food = 20
        markAllWorkersUsed(state, player)
      }
      const p0 = state.players[0]!
      p0.occupationPlayed = [PAWNBROKER]
      own(state, p0, [WELL])
    }, { round: 14 })
    let response = session.performRoundEnd()
    for (let step = 0; step < 60 && !sessionOptions(response).some(option => option.sourceCard === PAWNBROKER); step += 1) {
      expect(response.ok, response.error).toBe(true)
      expect(response.state.gameOver).toBe(false)
      const interaction = response.interaction
      if (interaction.stateId !== 'wait') throw new Error('Expected a settlement interaction')
      const { request, playerIndex } = interaction
      if (request.kind === 'feed') response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
      else if (request.kind === 'confirm-next-player' || request.kind === 'confirm-player-switch') response = session.resolveChoice(playerIndex, 'confirm')
      else if (sessionOptions(response).some(option => option.value === '__skip__')) response = session.resolveChoice(playerIndex, '__skip__')
      else throw new Error(`Unexpected settlement interaction: ${JSON.stringify(interaction)}`)
    }
    const entry = sessionOptions(response).find(option => option.sourceCard === PAWNBROKER)!
    const food = response.state.players[0]!.resources.food
    response = session.resolveChoice(0, entry.value)
    expect(response.ok, response.error).toBe(true)
    for (let step = 0; step < 10 && !response.state.gameOver; step += 1) {
      const interaction = response.interaction
      if (interaction.stateId !== 'wait') break
      response = session.resolveChoice(interaction.playerIndex, sessionOptions(response).some(option => option.value === '__skip__') ? '__skip__' : 'confirm')
    }
    expect(response.state.gameOver).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(food + 12)
    expect(cardEntry(response, WELL)).toMatchObject({ score: 0, pledgedBy: PAWNBROKER })
  })

  describe('S3 a pledged Fireplace cannot pay the Cooking Hearth upgrade', () => {
    const hearthSession = (pledged: boolean, clay: number) => setup(state => {
      const index = state.roundActionOrder.indexOf('major-improvement')
      const first = state.roundActionOrder[0]!
      state.roundActionOrder[0] = 'major-improvement'
      state.roundActionOrder[index] = first
      const p0 = state.players[0]!
      p0.occupationPlayed = [PAWNBROKER]
      own(state, p0, [FIREPLACE])
      p0.resources.clay = clay
      if (pledged) pledge(p0, FIREPLACE)
    })

    /** Choose a Cooking Hearth from the menu; its preview shows the payment the Session settles. */
    const buyHearth = (session: GameSession) => {
      const menu = session.takeAction(0, 'major-improvement')
      expect(menu.ok, menu.error).toBe(true)
      const hearths = sessionOptions(menu).filter(option => option.value.startsWith('Major_CookingHearth'))
      expect(hearths.length).toBeGreaterThan(0)
      const response = session.resolveChoice(0, hearths[0]!.value)
      expect(response.ok, response.error).toBe(true)
      expect(sessionOptions(response).some(option => option.effectPreview?.kind === 'payment')).toBe(false)
      return { preview: hearths[0]!.effectPreview, response }
    }

    it('control: an unpledged Fireplace is returned for the upgrade', () => {
      const session = hearthSession(false, 0)
      const bought = buyHearth(session)
      expect(bought.preview).toMatchObject({ kind: 'payment', cardUsed: FIREPLACE })
      const improvements = bought.response.state.players[0]!.improvements
      expect(improvements).not.toContain(FIREPLACE)
      expect(improvements.some(id => id.startsWith('Major_CookingHearth'))).toBe(true)
    })

    it('pledged with no clay: the upgrade is not available', () => {
      const session = hearthSession(true, 0)
      assertRejectedUnchanged(session, () => session.takeAction(0, 'major-improvement'))
    })

    it('pledged with 4 clay: only the clay payment remains and the Fireplace stays', () => {
      const session = hearthSession(true, 4)
      const { preview, response } = buyHearth(session)
      expect(preview).toMatchObject({ kind: 'payment', resourcesPaid: { clay: 4 } })
      expect(preview?.kind === 'payment' ? preview.cardUsed : 'not a payment').toBeUndefined()
      const p0 = response.state.players[0]!
      expect(p0.improvements).toContain(FIREPLACE)
      expect(p0.improvements.some(id => id.startsWith('Major_CookingHearth'))).toBe(true)
      expect(p0.resources.clay).toBe(0)
      expect(p0.cardStates[FIREPLACE]?.pledge).toEqual({ sourceCardId: PAWNBROKER })
    })
  })

  it('S4 C060_SmallPottersOven returns only an unpledged oven', () => {
    const session = setup(state => {
      const p0 = state.players[0]!
      own(state, p0, ['Major_ClayOven', 'Major_StoneOven'])
      pledge(p0, 'Major_ClayOven')
      p0.minorHand = ['C060_SmallPottersOven']
      p0.resources.clay = 2
    })
    const played = playMinor(session, 'C060_SmallPottersOven')
    expect(played.ok, played.error).toBe(true)
    const p0 = played.state.players[0]!
    expect(p0.minorPlayed).toContain('C060_SmallPottersOven')
    expect(p0.improvements).toEqual(['Major_ClayOven'])
    expect(p0.resources.food).toBe(5)
    expect(played.state.availableMajorImprovements).toContain('Major_StoneOven')
  })

  it.each([false, true])('S4 D027_Retraining offers the Joinery swap only when the Joinery is unpledged (pledged: %s)', pledged => {
    const session = setup(state => {
      const p0 = state.players[0]!
      own(state, p0, ['Major_Joinery'])
      p0.minorPlayed = ['D027_Retraining']
      setCardFlag(p0, 'D027_Retraining', true)
      if (pledged) pledge(p0, 'Major_Joinery')
      setWorkersAtHome(state, p0, 2)
    })
    const response = session.takeAction(0, 'forest')
    expect(response.ok, response.error).toBe(true)
    const swapOffered = sessionOptions(response).some(option => option.sourceCard === 'D027_Retraining')
    expect(swapOffered).toBe(!pledged)
    expect(response.state.players[0]!.improvements).toEqual(['Major_Joinery'])
  })

  describe('S4 a pledged CWM102_Ram must be fed and is never discarded', () => {
    const RAM = 'CWM102_Ram'
    const ramSession = (food: number) => {
      const session = createWorkSession(withManualReactionOrder({ seed: 1020, configure: state => {
        state.round = 7
        for (const player of state.players) {
          player.minorHand = ['__test_placeholder__']
          player.occupationHand = ['__test_placeholder__']
          player.resources.food = 10
          setWorkersAtHome(state, player, 2)
        }
        const p0 = state.players[0]!
        p0.minorPlayed = [RAM]
        p0.resources.food = food
        pledge(p0, RAM)
      } }))
      sessions.push(session)
      confirmTurns(session, session.takeAction(0, 'clay-pit'))
      confirmTurns(session, session.takeAction(1, 'forest'))
      confirmTurns(session, session.takeAction(0, 'reed-bank'))
      let response = session.takeAction(1, 'day-laborer')
      for (let step = 0; step < 32 && response.state.round === 7; step += 1) {
        expect(response.ok, response.error).toBe(true)
        expect(sessionOptions(response).some(option => option.sourceCard === RAM)).toBe(false)
        const interaction = response.interaction
        if (interaction.stateId !== 'wait') break
        const { request, playerIndex } = interaction
        if (request.kind === 'feed') response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
        else if (request.kind === 'confirm-player-switch') response = session.resolveChoice(request.fromPlayerIndex, 'confirm')
        else if (request.kind === 'confirm-next-player') response = session.resolveChoice(playerIndex, 'confirm')
        else if (sessionOptions(response).some(option => option.value === '__skip__')) response = session.resolveChoice(playerIndex, '__skip__')
        else break
      }
      expect(response.state.round).toBe(8)
      return response.state.players[0]!
    }

    it('pays the fee without offering to discard', () => {
      const p0 = ramSession(5)
      expect(p0.minorPlayed).toContain(RAM)
      expect(p0.resources).toMatchObject({ food: 0, begging: 0 })
    })

    it('takes a begging card for a fee it cannot pay', () => {
      const p0 = ramSession(0)
      expect(p0.minorPlayed).toContain(RAM)
      expect(p0.resources.begging).toBe(5)
    })
  })

  it('S8 M102_SavingsDeposit passes itself on at each Harvest, so it is never offered for a pledge', () => {
    const session = setup(state => {
      const p0 = state.players[0]!
      p0.occupationPlayed = [PAWNBROKER]
      p0.minorPlayed = ['M102_SavingsDeposit']
      own(state, p0, [WELL])
      for (const player of state.players) player.resources.food = 20
    }, { moor: true })
    const pledged = session.takeAnytimeAction(0, PLEDGE_ACTION)
    expect(pledged.ok, pledged.error).toBe(true)
    expect(pledged.interaction.stateId).not.toBe('wait')
    expect(pledged.state.players[0]!.cardStates[WELL]?.pledge).toEqual({ sourceCardId: PAWNBROKER })
    expect(pledged.state.players[0]!.cardStates.M102_SavingsDeposit?.pledge).toBeUndefined()
    expect(cardEntry(pledged, 'M102_SavingsDeposit')).toMatchObject({ score: 1 })
    expect(anytimeIds(pledged)).not.toContain(PLEDGE_ACTION)
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, PLEDGE_ACTION))
  })

  it('S6 an opponent pledge does not lock my own Fireplace', () => {
    const session = setup(state => {
      const index = state.roundActionOrder.indexOf('major-improvement')
      const first = state.roundActionOrder[0]!
      state.roundActionOrder[0] = 'major-improvement'
      state.roundActionOrder[index] = first
      own(state, state.players[0]!, [FIREPLACE])
      const p1 = state.players[1]!
      p1.occupationPlayed = [PAWNBROKER]
      own(state, p1, ['Major_Fireplace2'])
      pledge(p1, 'Major_Fireplace2')
    })
    const menu = session.takeAction(0, 'major-improvement')
    expect(menu.ok, menu.error).toBe(true)
    const hearth = sessionOptions(menu).find(option => option.value.startsWith('Major_CookingHearth'))!
    expect(hearth.effectPreview).toMatchObject({ cardUsed: FIREPLACE })
    const bought = session.resolveChoice(0, hearth.value)
    expect(bought.ok, bought.error).toBe(true)
    expect(bought.state.players[0]!.improvements).not.toContain(FIREPLACE)
    expect(bought.state.players[1]!.improvements).toEqual(['Major_Fireplace2'])
  })

  it('S7 a pledge is not a negative score for C031_WritingChamber', () => {
    const scoresFor = (pledged: boolean) => {
      const session = setup(state => {
        const p0 = state.players[0]!
        own(state, p0, [WELL])
        p0.minorPlayed = ['C031_WritingChamber']
        if (pledged) pledge(p0, WELL)
      })
      return session.getState()
    }
    const plain = scoresFor(false)
    const pledged = scoresFor(true)
    expect(bonusEntries(pledged, 'C031_WritingChamber')).toEqual(bonusEntries(plain, 'C031_WritingChamber'))
    expect(pledged.scores![0]!.total).toBe(plain.scores![0]!.total - 4)
  })
})
