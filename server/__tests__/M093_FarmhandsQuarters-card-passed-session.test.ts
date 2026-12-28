import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { CardImpl } from '../../shared/cards/registry'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed, setWorkersAtHome } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'M093_FarmhandsQuarters'
const PASS_TWO = 'TEST_PassTwoImprovements'
const PASS_OCCUPATION = 'TEST_PassOccupation'
const testCards: Record<string, CardImpl> = {
  [PASS_TWO]: { listeners: [{
    id: PASS_TWO, cardIds: [PASS_TWO], actionSpaces: ['day-laborer'], phases: ['after'], mandatory: true,
    handler: () => ({ sourceCard: PASS_TWO, flow: { type: 'seq', children: ['A001_Shelter', 'G075_WinterDeadwood'].map(cardId => ({ type: 'leaf' as const, actionId: 'pass-minor-card-to-left', sourceCard: PASS_TWO, params: { cardId } })) } }),
  }] },
  [PASS_OCCUPATION]: { listeners: [{
    id: PASS_OCCUPATION, cardIds: [PASS_OCCUPATION], actionSpaces: ['day-laborer'], phases: ['after'], mandatory: true,
    handler: () => ({ sourceCard: PASS_OCCUPATION, flow: { type: 'leaf', actionId: 'pass-minor-card-to-left', sourceCard: PASS_OCCUPATION, params: { cardId: 'A125_Priest' } } }),
  }] },
}

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(s => s.dispose()))

const make = (playerCount: number, configure: (st: GameState, players: PlayerState[]) => void) => {
  const s = createWorkSession({
    seed: 9093, cardImpls: testCards,
    options: { playerCount, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true, deckIds: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] },
    configure: st => {
      st.round = 6
      st.currentPlayerIndex = 0
      st.actionSpaces.forEach(space => { space.takenBy = [] })
      for (const p of st.players) {
        setWorkersAtHome(st, p, 2)
        Object.assign(p, { minorHand: ['__test_placeholder__'], occupationHand: ['__test_placeholder__'], minorPlayed: [], occupationPlayed: [], improvements: [], cardStates: {} })
        Object.assign(p.resources, { wood: 0, clay: 0, reed: 0, stone: 0, food: 20, grain: 0, vegetable: 0 })
      }
      st.players[0]!.minorPlayed = [CARD_ID]
      configure(st, st.players)
    },
  })
  sessions.push(s)
  return s
}
type Opt = { value: string; sourceCard?: string }
const options = (r: SessionResponse): Opt[] => r.interaction.stateId === 'wait' ? ((r.interaction.request as { options?: Opt[] }).options ?? []) : []
const kind = (r: SessionResponse) => r.interaction.stateId === 'wait' ? r.interaction.request.kind : r.interaction.stateId
const finishTurn = (s: GameSession, r: SessionResponse, pick: (r: SessionResponse) => string | undefined = () => undefined) => {
  let cur = r
  for (let i = 0; i < 10 && cur.ok && cur.interaction.stateId === 'wait' && kind(cur) !== 'confirm-next-player'; i++) {
    if (kind(cur) === 'confirm-player-switch') { cur = s.resolveChoice((cur.interaction.request as unknown as { fromPlayerIndex: number }).fromPlayerIndex, 'confirm'); continue }
    const value = pick(cur) ?? options(cur).find(o => o.value === '__skip__' || o.value === '__pass__')?.value ?? options(cur).find(o => !o.value.startsWith('__'))?.value
    if (!value) break
    cur = s.resolveChoice(cur.interaction.playerIndex, value)
  }
  expect(cur.ok, cur.ok ? '' : cur.error).toBe(true)
  return cur
}
const nextSeat = (s: GameSession, r: SessionResponse) => kind(r) === 'confirm-next-player' ? s.resolveChoice(r.interaction.stateId === 'wait' ? r.interaction.playerIndex : 0, 'confirm') : r
const food = (r: SessionResponse, seat = 0) => r.state.players[seat]!.resources.food
const passedTo = (r: SessionResponse, seat: number) => r.state.events.filter(e => e.type === 'card.passed' && e.toPlayerId === r.state.players[seat]!.id)

const playPassingMinor = (s: GameSession, seat: number, cardId: string) => {
  let r = s.takeAction(seat, 'meeting-place')
  r = finishTurn(s, r, x => options(x).find(o => o.value === cardId)?.value ?? options(x).find(o => o.value.includes('improvement'))?.value)
  return r
}

describe('M093_FarmhandsQuarters pays for each improvement received from the right', () => {
  it('a passing minor played by the right player pays 1 food once, before that turn ends', () => {
    const s = make(3, (_st, [, , right]) => { right!.minorHand = ['A001_Shelter'] })
    const st = s.getState().state
    st.currentPlayerIndex = 2
    s.loadState(st)
    const r = playPassingMinor(s, 2, 'A001_Shelter')
    expect(kind(r)).toBe('confirm-next-player')
    expect(r.state.players[0]!.minorHand).toContain('A001_Shelter')
    expect(passedTo(r, 0)).toHaveLength(1)
    expect(food(r)).toBe(21)
  })

  it('the owner passing its own minor to the left pays nothing', () => {
    const s = make(3, (_st, [owner]) => { owner!.minorHand = ['A001_Shelter'] })
    const r = playPassingMinor(s, 0, 'A001_Shelter')
    expect(r.state.players[1]!.minorHand).toContain('A001_Shelter')
    expect(food(r)).toBe(20)
  })

  it('in a 2-player game the other player passing a minor pays 1 food', () => {
    const s = make(2, (_st, [, other]) => { other!.minorHand = ['A001_Shelter'] })
    const st = s.getState().state
    st.currentPlayerIndex = 1
    s.loadState(st)
    const r = playPassingMinor(s, 1, 'A001_Shelter')
    expect(r.state.players[0]!.minorHand).toContain('A001_Shelter')
    expect(food(r)).toBe(21)
  })

  const dismissal = (giverSeat: number, occupants: number[]) => {
    const s = make(3, (_st, players) => { players[giverSeat]!.minorPlayed = ['H025_Dismissal'] })
    for (const seat of occupants) {
      const st = s.getState().state
      st.currentPlayerIndex = seat
      s.loadState(st)
      nextSeat(s, finishTurn(s, s.takeAction(seat, 'day-laborer')))
    }
    const st = s.getState().state
    st.currentPlayerIndex = giverSeat
    s.loadState(st)
    const before = food(s.getState())
    const r = finishTurn(s, s.takeAction(giverSeat, 'day-laborer'))
    return { r, gained: food(r) - before }
  }

  it('H025_Dismissal handed over by the right player pays 1 food', () => {
    const { r, gained } = dismissal(2, [0])
    expect(r.state.players[0]!.minorHand).toContain('H025_Dismissal')
    expect(gained).toBe(1)
  })

  it('H025_Dismissal handed by the right player to another player pays nothing', () => {
    const { r, gained } = dismissal(2, [1])
    expect(r.state.players[1]!.minorHand).toContain('H025_Dismissal')
    expect(gained).toBe(0)
  })

  it('H025_Dismissal handed over by the left player pays nothing', () => {
    const { r, gained } = dismissal(1, [0])
    expect(r.state.players[0]!.minorHand).toContain('H025_Dismissal')
    expect(gained).toBe(0)
  })

  it('two improvements passed in one action pay 2 food', () => {
    const s = make(3, (st, [, , right]) => { right!.minorPlayed = [PASS_TWO, 'A001_Shelter', 'G075_WinterDeadwood']; st.currentPlayerIndex = 2 })
    const r = finishTurn(s, s.takeAction(2, 'day-laborer'))
    expect(passedTo(r, 0)).toHaveLength(2)
    expect(food(r)).toBe(22)
  })

  it('M102_SavingsDeposit passed on by the right player at the start of a harvest pays 1 food', () => {
    const s = make(3, (st, [, , right]) => {
      right!.minorPlayed = ['M102_SavingsDeposit']
      st.round = 4
      for (const p of st.players) markAllWorkersUsed(st, p)
    })
    let r = s.performRoundEnd()
    for (let i = 0; i < 12 && r.ok && r.interaction.stateId === 'wait' && kind(r) !== 'heating'; i++) {
      const value = options(r).find(o => o.value === '__skip__' || o.value === '__pass__')?.value ?? options(r).find(o => !o.value.startsWith('__'))?.value ?? 'confirm'
      r = s.resolveChoice(r.interaction.playerIndex, value)
    }
    expect(r.ok, r.ok ? '' : r.error).toBe(true)
    expect(passedTo(r, 0).filter(e => e.type === 'card.passed' && e.cardId === 'M102_SavingsDeposit')).toHaveLength(1)
    expect(r.state.players[0]!.cardStates[CARD_ID]?.extraData?.resourceStats?.gained?.food).toBe(1)
  })

  it('an occupation passed from the right pays nothing', () => {
    const s = make(3, (st, [, , right]) => { right!.minorPlayed = [PASS_OCCUPATION, 'A125_Priest']; st.currentPlayerIndex = 2 })
    const r = finishTurn(s, s.takeAction(2, 'day-laborer'))
    expect(passedTo(r, 0)).toHaveLength(1)
    expect(food(r)).toBe(20)
  })
})
