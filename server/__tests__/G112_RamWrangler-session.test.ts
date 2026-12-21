import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const CARD_ID = 'G112_RamWrangler'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const endRound = (round: number, configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7112,
    configure: state => {
      state.round = round
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        player.pastures = []
        Object.assign(player.resources, { food: 10, grain: 0, sheep: 0, boar: 0, cattle: 0 })
        markAllWorkersUsed(state, player)
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return autoAdvanceRoundEnd(session, {
    onChoice: interaction => {
      const breed = interaction.request.options?.find(option => option.value !== '__skip__' && option.value !== '__pass__')
      return breed ? session.resolveChoice(interaction.playerIndex, breed.value) : undefined
    },
  })
}

const harvest = (configure: (player: PlayerState, state: GameState) => void) => endRound(4, configure)

const pasture = (player: PlayerState, animalType: 'sheep' | 'boar') => {
  player.resources[animalType] = 2
  player.pastures = [{
    id: `ram-${animalType}`, size: 2, stables: 0, animalType, animalCount: 2,
    tiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }],
  }]
}

describe('G112 Ram Wrangler', () => {
  it('positive: breeding sheep in the harvest gives one grain', () => {
    const response = harvest(player => {
      player.occupationPlayed = [CARD_ID]
      pasture(player, 'sheep')
    })
    expect(response.state.round).toBe(5)
    expect(response.state.players[0]!.resources.sheep).toBe(3)
    expect(response.state.players[0]!.resources.grain).toBe(1)
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(true)
  })

  it('positive: breeding sheep outside the harvest also gives one grain', () => {
    const response = endRound(2, player => {
      player.occupationPlayed = [CARD_ID, 'D167_PureBreeder']
      pasture(player, 'sheep')
    })
    expect(response.state.round).toBe(3)
    expect(response.state.players[0]!.resources.sheep).toBe(3)
    expect(response.state.players[0]!.resources.grain).toBe(1)
  })

  it('negative: breeding only boar, or the card in hand, gives no grain', () => {
    const boar = harvest(player => {
      player.occupationPlayed = [CARD_ID]
      pasture(player, 'boar')
    })
    expect(boar.state.players[0]!.resources.boar).toBe(3)
    expect(boar.state.players[0]!.resources.grain).toBe(0)

    const inHand = harvest(player => {
      player.occupationHand = [CARD_ID]
      pasture(player, 'sheep')
    })
    expect(inHand.state.players[0]!.resources.sheep).toBe(3)
    expect(inHand.state.players[0]!.resources.grain).toBe(0)
  })
})
