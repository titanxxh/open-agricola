import { expect, it } from 'vitest'
import { getCardStack } from '../../shared/cards/helpers/card-state'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'

it.each(['C043_FarmBuilding', 'C115_Sower', 'E128_Saddler', 'E165_MasterHuntsman'])(
  '%s counts a Fireplace upgrade as a major improvement',
  card => {
    const upgrade = 'A060_OrientalFireplace'
    const session = mixedSession(5, (state, player) => {
      revealSpace(state, 'major-improvement')
      player.improvements = ['Major_Fireplace1']
      state.availableMajorImprovements = []
      player.minorHand = [upgrade]
      if (card === 'C043_FarmBuilding') player.minorPlayed = [card]
      else player.occupationPlayed = [card]
    })
    const response = playImprovement(session, upgrade)
    const owner = response.state.players[0]!
    expect(owner.minorPlayed).toContain(upgrade)
    if (card === 'C043_FarmBuilding') {
      expect(response.state.futureMeeples.filter(entry => entry.cardId === card).map(entry => entry.round)).toEqual([6, 7, 8])
    } else if (card === 'C115_Sower') {
      expect(getCardStack(owner, card)).toEqual(['reed'])
    } else if (card === 'E128_Saddler') {
      expect(response.interaction).toMatchObject({ promptKey: 'ui.interactionSaddlerPlow' })
    } else {
      expect(owner.resources.boar).toBe(1)
    }
  },
)
