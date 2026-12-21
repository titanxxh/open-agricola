import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { deriveVirtualTileCol, getLogicalFields } from '../../shared/cards/helpers/card-field'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'

const CARD_ID = 'F115_LandscapeGardener'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6115,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        Object.assign(player.resources, { food: 10, grain: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const COL = deriveVirtualTileCol(CARD_ID, 0)

const stacks = (response: SessionResponse) =>
  readCardExtraData<unknown[]>(response.state.players[0]!, CARD_ID, 'cardFieldStacks')

const fieldPoints = (response: SessionResponse) =>
  response.scores[0]!.categories.find(category => category.key === 'fields')?.total

describe('F115 Landscape Gardener', () => {
  it('positive: playing it offers a Sow action that plants both card slots', () => {
    const session = setup(player => {
      player.occupationHand = [CARD_ID]
      Object.assign(player.resources, { grain: 1, vegetable: 1 })
    })
    let response = playOccupation(session, CARD_ID)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionOptionalAction', sourceCard: CARD_ID })
    const sow = response.interaction.stateId === 'wait'
      ? response.interaction.request.options?.find(option => option.value !== '__skip__') : undefined
    response = session.resolveChoice(0, sow!.value)
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'sow' } } })
    response = session.commitSelectionChoice(0, {
      crops: [{ row: -1, col: COL, crop: 'grain' }, { row: -1, col: COL + 1, crop: 'vegetable' }],
    })

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 0, vegetable: 0 })
    expect(stacks(response)).toEqual([{ crop: 'grain', remaining: 3 }, { crop: 'vegetable', remaining: 2 }])
  })

  it('positive: the card is one logical field and adds nothing to base field scoring', () => {
    const response = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.fields = [{ row: 0, col: 3, stacks: [] }, { row: 0, col: 4, stacks: [] }]
    }).getState()
    expect(getLogicalFields(response.state.players[0]!)).toHaveLength(3)
    expect(fieldPoints(response)).toBe(1)
  })

  it('negative: declining the Sow action plants nothing, and the card in hand is no field', () => {
    const session = setup(player => {
      player.occupationHand = [CARD_ID]
      Object.assign(player.resources, { grain: 1 })
    })
    const offer = playOccupation(session, CARD_ID)
    expect(offer.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionOptionalAction', sourceCard: CARD_ID })
    const response = session.resolveChoice(0, '__skip__')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.grain).toBe(1)
    expect(stacks(response) ?? [null, null]).toEqual([null, null])

    const inHand = setup(player => {
      player.occupationHand = [CARD_ID]
      player.fields = [{ row: 0, col: 3, stacks: [] }, { row: 0, col: 4, stacks: [] }]
    }).getState()
    expect(getLogicalFields(inHand.state.players[0]!)).toHaveLength(2)
  })
})
