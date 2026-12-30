import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import { answerHarvest, createIrrigationGame, enterHarvestRound, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'

const CARD_ID = 'W118_Cidery'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const trees = [{ row: 0, col: 4, wood: 1 }, { row: 1, col: 4, wood: 1 }, { row: 2, col: 4, wood: 1 }]

describe.each(irrigationVariants)('W118 Cidery: %s', (_name, options) => {
  const ciderAfter = (round: number, zone: 'minorPlayed' | 'minorHand') => {
    const session = createIrrigationGame((state, player) => {
      player[zone] = [CARD_ID]
      enterHarvestRound(state, round)
    }, options)
    sessions.push(session)
    const cider = answerHarvest(session).state.players.map(player => player.resources.cider)
    return { cider, events: session.state.events }
  }

  it('positive: gives its owner 1 cider at the start of a harvest, before the field phase', () => {
    const { cider, events } = ciderAfter(4, 'minorPlayed')
    expect(cider).toEqual([2, 1])
    expect(events.filter(event => event.type.startsWith('harvest.') || event.type === 'card.triggered').slice(0, 3)).toMatchObject([
      { type: 'harvest.started' },
      { type: 'card.triggered', cardId: CARD_ID },
      { type: 'harvest.phaseStarted', harvestPhase: 'field' },
    ])
  })

  it('negative: a round without a harvest and the card in the hand give nothing', () => {
    expect(ciderAfter(3, 'minorPlayed').cider).toEqual([1, 1])
    expect(ciderAfter(4, 'minorHand').cider).toEqual([1, 1])
  })

  it('needs 3 fruit trees to be played', () => {
    const game = (count: number) => {
      const session = createIrrigationGame((_state, player) => {
        player.minorHand = [CARD_ID]
        player.resources.wood = 3
        player.fruitTrees = trees.slice(0, count)
      }, options)
      sessions.push(session)
      return session
    }
    const { state } = playFromHand(game(3), CARD_ID)
    expect(state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(state.players[0]!.resources).toMatchObject({ wood: 0, cider: 1 })
    expect(JSON.stringify(game(2).takeAction(0, 'meeting-place').interaction)).not.toContain(CARD_ID)
  })
})
