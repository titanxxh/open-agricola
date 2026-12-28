import { afterEach, describe, expect, it } from 'vitest'
import type { SessionResponse } from '../game/authoritative-session'
import { cardSession, disposeCardSessions, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

const harvestWithCardField = (seat: number, cardId: string, crop: 'wood' | 'vegetable') => cardSession({ round: 4 }, (_first, state) => {
  for (const player of state.players) player.resources.food = 10
  const owner = state.players[seat]!
  owner.minorPlayed = [cardId]
  owner.cardStates = { [cardId]: { extraData: { cardFieldStacks: [{ crop, remaining: 1 }] } } }
})
const movedTo = (r: SessionResponse, cardId: string) => r.state.events
  .flatMap(event => event.type === 'resource.moved' && event.reason === 'cardEffect' && event.sourceCardId === cardId && event.to.kind === 'player'
    ? [[event.to.playerId, event.resources]] : [])

describe('card field rewards in the Harvest', () => {
  it.each([0, 1])('give the Cherry Orchard vegetable to its owner in seat %i', seat => {
    const r = endRound(harvestWithCardField(seat, 'E068_CherryOrchard', 'wood'))
    expect(r.state.players.map(player => player.resources.vegetable)).toEqual(seat === 0 ? [1, 0] : [0, 1])
    expect(movedTo(r, 'E068_CherryOrchard')).toEqual([[r.state.players[seat]!.id, { vegetable: 1 }]])
  })

  it.each([0, 1])('ask the Lettuce Patch owner in seat %i to convert the harvested vegetable', seat => {
    const asked: number[] = []
    const r = endRound(harvestWithCardField(seat, 'C070_LettucePatch', 'vegetable'), (interaction, session) => {
      if (interaction.sourceCard !== 'C070_LettucePatch') return undefined
      asked.push(interaction.playerIndex)
      const option = interaction.request.options?.find(entry => entry.value !== '__skip__')
      return option && session.resolveChoice(interaction.playerIndex, option.value)
    })
    expect(asked).toEqual([seat])
    expect(r.state.players.map(player => player.resources.vegetable)).toEqual([0, 0])
    expect(movedTo(r, 'C070_LettucePatch')).toEqual([[r.state.players[seat]!.id, { food: 4 }]])
  })
})
