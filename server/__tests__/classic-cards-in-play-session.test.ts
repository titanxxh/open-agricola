import { describe, expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor, playOccupation } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { wmBonus } from './_helpers/classic-wm-session'

const lawyer = 'CFL047_FarmLawyer'
const hidden = lawyer + ':faceDown:1'
const clock = 'CWM070_ClockworkMan'
const farmboy = 'CWM031_HumbleFarmboy'

describe('physical cards in front of each player', () => {
  it('scores a three-way Humble Farmboy tie after Farm Lawyer passes and leaves one occupation face down', () => {
    const session = mixedSession(5, (state, player, opponent) => {
      player.occupationHand = [lawyer]
      player.resources.food = 1
      opponent.resources.food = 7
      opponent.occupationPlayed = [farmboy]
      state.players[2]!.resources.food = 1
      state.players[2]!.occupationPlayed = ['A098_StableArchitect']
      state.ordinaryCardDecks.occupation = ['A099_FellowGrazer']
    }, 3)
    const r = confirmTurns(session, playOccupation(session, lawyer))
    expect(r.state.players[0]!.extraOccupationsFromCards).toEqual([hidden])
    expect(r.state.players[0]!.occupationPlayed).toEqual([])
    expect([0, 1, 2].map(seat => wmBonus(r, 31, seat))).toEqual([3, 3, 3])
  })

  it.each([
    { card: 'C032_AbortOriel', limit: 5, upper: true },
    { card: 'E041_MuddyWaters', limit: 5, upper: false },
    { card: 'D047_Churchyard', limit: 10, upper: false },
  ])('$card counts a face-down occupation but counts Clockwork Man once', ({ card, limit, upper }) => {
    for (const faceDown of [true, false]) {
      const session = mixedSession(5, (_state, player, opponent) => {
        player.minorHand = [card]
        Object.assign(player.resources, { clay: 2, stone: 1, reed: 1 })
        const subject = upper ? opponent : player
        subject.minorPlayed = [clock, ...Array.from({ length: limit - 2 }, (_, i) => 'played-' + i)]
        subject.extraOccupationsFromCards = faceDown ? [clock, hidden] : [clock]
        subject.cardStates[lawyer] = { extraData: { faceDownOccupations: faceDown ? ['A099_FellowGrazer'] : [] } }
      })
      const r = playMinor(session, card)
      expect(r.ok, r.error).toBe(true)
      expect(r.state.players[0]!.minorPlayed.includes(card)).toBe(faceDown !== upper)
    }
  })
})
