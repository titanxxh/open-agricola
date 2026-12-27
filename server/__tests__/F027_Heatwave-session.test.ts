import { afterEach, describe, expect, it, onTestFinished } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { getAvailableMajorImprovementIds, takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import { isCardFlagged } from '../../shared/cards/helpers/card-state'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { restoreSession } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, ok, playMinor, waiting } from './_helpers/single-card-session'

const id = 'F027_Heatwave'
const FIREPLACE = 'Major_Fireplace1'
const HEARTH = 'Major_CookingHearth1'
afterEach(disposeCardSessions)

const own = (state: GameState, seat: number, ...majors: string[]) => {
  for (const major of majors) takeMajorImprovementFromSupply(state, major)
  state.players[seat]!.improvements.push(...majors)
}
const start = (configure: (player: PlayerState, state: GameState) => void = () => {}) => cardSession({ round: 2 }, (player, state) => {
  player.minorHand = [id]
  player.houseType = 'clay'
  Object.assign(player.resources, { stone: 1, clay: 10 })
  configure(player, state)
})
const choices = (r: SessionResponse) => (waiting(r).request.options ?? []).map(option => option.value).sort()
const supply = (session: GameSession) => session.withCtx(() => getAvailableMajorImprovementIds(session.state))
const playedPayment = (r: SessionResponse, cardId: string) =>
  r.state.events.flatMap(event => event.type === 'card.played' && event.cardId === cardId ? [event.payment] : []).at(-1)

describe('F027 Heatwave', () => {
  it('builds a Fireplace for free and offers no Cooking Hearth without a Fireplace to return', () => {
    const session = start()
    const offered = playMinor(session, id)
    expect(waiting(offered).sourceCard).toBe(id)
    expect(choices(offered)).toEqual(['Major_Fireplace1', 'Major_Fireplace2'])
    expect(session.resolveChoice(0, HEARTH).ok).toBe(false)
    const r = ok(session.resolveChoice(0, 'Major_Fireplace2'))
    expect(r.state.players[0]!.improvements).toEqual(['Major_Fireplace2'])
    expect(goodsOf(r)).toMatchObject({ clay: 10, stone: 0 })
    expect(waiting(r).request.kind).toBe('confirm-next-player')
  })

  it('builds the only Fireplace left without asking', () => {
    const session = start((_, state) => own(state, 1, FIREPLACE))
    const r = playMinor(session, id)
    expect(waiting(r).request.kind).toBe('confirm-next-player')
    expect(r.state.players[0]!.improvements).toEqual(['Major_Fireplace2'])
    expect(goodsOf(r)).toMatchObject({ clay: 10, stone: 0 })
  })

  it('upgrades a Fireplace by returning it instead of paying clay', () => {
    const session = start((player, state) => {
      own(state, 0, FIREPLACE)
      player.minorPlayed = ['A041_VegetableSlicer']
    })
    const offered = playMinor(session, id)
    expect(choices(offered)).toEqual(['Major_CookingHearth1', 'Major_CookingHearth2', 'Major_Fireplace2'])
    const restored = restoreSession(session)
    onTestFinished(() => restored.dispose())
    const r = ok(restored.resolveChoice(0, HEARTH))
    expect(r.state.players[0]!.improvements).toEqual([HEARTH])
    expect(supply(restored)).toContain(FIREPLACE)
    expect(playedPayment(r, HEARTH)).toMatchObject({ resources: {}, returnedCardId: FIREPLACE })
    expect(goodsOf(r)).toMatchObject({ clay: 10, wood: 2, vegetable: 1 })
  })

  it('keeps Negotiation out of the upgrade payment', () => {
    const session = start((player, state) => {
      own(state, 0, FIREPLACE, 'Major_Well')
      player.minorPlayed = ['G027_Negotiation']
    })
    playMinor(session, id)
    const r = ok(session.resolveChoice(0, HEARTH))
    expect(waiting(r).request.kind).toBe('confirm-next-player')
    expect([...r.state.players[0]!.improvements].sort()).toEqual([HEARTH, 'Major_Well'])
    expect(isCardFlagged(r.state.players[0]!, 'G027_Negotiation')).toBe(false)
    expect(supply(session)).toContain(FIREPLACE)
  })

  it('needs a clay or stone house and a Fireplace to build or upgrade', () => {
    const wooden = start(player => { player.houseType = 'wood' })
    expect(playMinor(wooden, id).state.players[0]!.minorPlayed).not.toContain(id)

    const noFireplace = start((_, state) => own(state, 1, 'Major_Fireplace1', 'Major_Fireplace2'))
    expect(playMinor(noFireplace, id).state.players[0]!.minorPlayed).not.toContain(id)

    const upgradeOnly = start((_, state) => {
      own(state, 0, FIREPLACE)
      own(state, 1, 'Major_Fireplace2')
    })
    expect(choices(playMinor(upgradeOnly, id))).toEqual(['Major_CookingHearth1', 'Major_CookingHearth2'])
  })
})
