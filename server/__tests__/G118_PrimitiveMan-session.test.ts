import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'G118_PrimitiveMan'
afterEach(disposeCardSessions)

describe('G118 Primitive Man', () => {
  const enter = (round: number, good?: 'reed' | 'sheep', improvements: string[] = []) => {
    const session = cardSession({ round: round - 1 }, player => {
      player.occupationPlayed = [CARD_ID]
      player.improvements = improvements
      player.resources.food = 4
    })
    let choices = 0
    const response = endRound(session, interaction => {
      const options = interaction.request.options!.filter(option => option.value !== '__skip__')
      choices = Math.max(choices, options.length)
      const option = options.find(entry => good && entry.effectPreview?.resourcesGained?.[good] === 1) ?? options[0]!
      return session.resolveChoice(0, option.value)
    })
    const { wood, reed, sheep } = goodsOf(response)
    return { choices, wood, reed, sheep }
  }

  it('positive: rounds 1 to 5 give one wood', () => {
    expect(enter(5)).toEqual({ choices: 0, wood: 1, reed: 0, sheep: 0 })
  })

  it('positive: rounds 6 to 9 give one building resource of choice', () => {
    expect(enter(6, 'reed')).toEqual({ choices: 4, wood: 0, reed: 1, sheep: 0 })
  })

  it('positive: from round 10 on any good can be chosen', () => {
    expect(enter(10, 'sheep')).toEqual({ choices: 10, wood: 0, reed: 0, sheep: 1 })
  })

  it('negative: with an improvement nothing is given', () => {
    expect(enter(5, undefined, ['Major_Fireplace1'])).toEqual({ choices: 0, wood: 0, reed: 0, sheep: 0 })
  })
})
