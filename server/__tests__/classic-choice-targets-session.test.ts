import { describe, expect, it } from 'vitest'
import { getActionSpaceAttachments } from '../../shared/cards/helpers/card-state'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const mail = 'CWM035_Mailman'
const lender = 'CWM043_ResourceLender'
const fool = 'CWM053_VillageFool'
const donkey = 'CWM074_Donkey'
const wine = 'CWM114_WineCloset'

describe('decisions and forced targets', () => {
  it.each([true, false])('Mailman may leave a bundle for the next visitor, accept=%s', accept => {
    const session = mixedSession(5, (_state, player, opponent) => {
      player.occupationPlayed = [mail]
      player.cardStates[mail] = { extraData: {
        actionSpaceAttachments: [{ spaceId: 'farm-expansion', resources: { wood: 2 } }],
      } }
      opponent.minorPlayed = ['CWM092_Keys']
      player.resources.wood = 2
      opponent.resources.wood = 2
    })
    const offer = session.takeAction(0, 'farm-expansion')
    expect(sessionOptions(offer).map(o => o.value)).toContain('__skip__')
    const first = accept ? resolveNonSkipChoice(session, offer) : session.resolveChoice(0, '__skip__')
    expect(first.ok).toBe(true)
    expect(first.state.players[0]!.resources).toMatchObject({ wood: accept ? 4 : 2, food: 10 })
    expect(getActionSpaceAttachments(first.state.players[0]!, mail)).toHaveLength(accept ? 0 : 1)
    confirmTurns(session, session.commitSelectionChoice(0, { stables: [{ row: 0, col: 1 }] }))
    const next = session.takeAction(1, 'farm-expansion')
    expect(next.ok, next.error).toBe(true)
    expect(sessionOptions(next).some(o => o.sourceCard === mail)).toBe(!accept)
    if (!accept) {
      const paid = resolveNonSkipChoice(session, next)
      expect(paid.state.players[1]!.resources).toMatchObject({ wood: 4, food: 9 })
      expect(paid.state.players[0]!.resources.food).toBe(11)
      expect(getActionSpaceAttachments(paid.state.players[0]!, mail)).toEqual([])
    }
  })

  it.each([true, false])('Resource Lender schedules the only remaining material automatically, accept=%s', accept => {
    const session = mixedSession(5, (state, player) => {
      player.occupationPlayed = [lender]
      state.actionSpaces.find(s => s.id === 'forest')!.resources.wood = 3
    })
    const offer = session.takeAction(0, 'forest')
    expect(sessionOptions(offer).map(o => o.value)).toContain('__skip__')
    const result = accept ? resolveNonSkipChoice(session, offer) : session.resolveChoice(0, '__skip__')
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources.wood).toBe(accept ? 0 : 3)
    const entries = result.state.futureMeeples.filter(e => e.cardId === lender)
    expect(entries.map(e => e.round)).toEqual(accept ? [6, 7, 8, 9] : [])
    expect(sessionOptions(result).map(o => o.value)).not.toContain('wood')
  })

  it('assigns the only pasture to the Donkey without prompting for a pasture', () => {
    const session = mixedSession(5, (_state, player) => {
      player.minorHand = [donkey]
      player.pastures = [{ id: 'pasture-1', tiles: [{ row: 0, col: 1 }], animalType: null, animalCount: 0 }]
      player.fenceSegments = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'].map(edge => ({
        edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id },
      }))
    })
    const r = playMinor(session, donkey)
    expect(r.state.players[0]!.cardStates[donkey]?.extraData?.pastureTile).toBe('0-1')
    expect(sessionOptions(r).map(o => o.value)).not.toContain('pasture-1')
  })

  it.each([12, 13])('Wine Closet schedules the only future round or asks for a choice in round %s', round => {
    const session = mixedSession(round, (_state, player) => {
      player.minorPlayed = [wine]
      player.resources.vegetable = 1
    })
    let r = session.takeAnytimeAction(0, wine + '-store')
    if (round === 12) {
      expect(sessionOptions(r).map(o => o.value)).toEqual(['wine:13', 'wine:14'])
      r = session.resolveChoice(0, 'wine:14')
    }
    expect(r.ok).toBe(true)
    expect(r.state.players[0]!.resources.vegetable).toBe(0)
    expect(r.state.players[0]!.cardStates[wine]?.extraData?.wine).toEqual([{ round: 14, count: 1 }])
  })

  it.each(['one', 'two', 'decline'])('Village Fool waits for consent and only asks which card when necessary, %s', mode => {
    const session = mixedSession(5, (state, player) => {
      player.occupationPlayed = [fool]
      player.occupationHand = ['__test_placeholder__']
      player.minorHand = mode === 'two' ? [donkey, wine] : [donkey]
      for (const p of state.players) markAllWorkersUsed(state, p)
    })
    const offer = session.performRoundEnd()
    expect(sessionOptions(offer).map(o => o.value)).toContain('__skip__')
    let r = mode === 'decline' ? session.resolveChoice(0, '__skip__') : resolveNonSkipChoice(session, offer)
    if (mode === 'two') {
      expect(sessionOptions(r).map(o => o.value)).toEqual(['store:0', 'store:1'])
      r = session.resolveChoice(0, 'store:1')
    }
    expect(r.ok, r.error).toBe(true)
    expect(r.state.players[0]!.minorHand).toEqual(mode === 'one' ? [] : [donkey])
    expect(r.state.players[0]!.cardStates[fool]?.counters?.cards ?? 0).toBe(mode === 'decline' ? 0 : 1)
  })
})
