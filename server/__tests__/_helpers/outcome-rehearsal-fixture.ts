import assert from 'node:assert/strict'
import type { SessionResponse } from '../../game/authoritative-session'
import { order as roundActionOrder } from './audit/ae-negative-33-native'
import { getChoiceOptions } from './session-assertions'
import { createWorkSession } from './session-fixtures'

export const paperKnifeCandidates = ['D162_ClayFirer', 'D122_ClayCarrier', 'E105_Pioneer']

/** Stop at the selection before A003_PaperKnife draws during a mandatory renovation. */
export function createPaperKnifeSelection(seed = 4233, candidates = paperKnifeCandidates) {
  const session = createWorkSession({
    seed,
    configure(state) {
      state.round = 6
      state.roundActionOrder = [...roundActionOrder]
      const player = state.players[0]!
      Object.assign(player.resources, { wood: 0, clay: 0, reed: 0, food: 5 })
      player.occupationPlayed = ['B145_BrushwoodCollector', 'D117_WoodExpert']
      player.minorPlayed = ['C028_TeachersDesk']
      player.occupationHand = ['A096_TaskArtisan', ...candidates]
      player.minorHand = ['A003_PaperKnife']
    },
  })
  const acceptFlow = (response: SessionResponse, sourceCard: string) => {
    assert.equal(response.ok, true, response.error)
    const option = getChoiceOptions(response).find(o => o.sourceCard === sourceCard && o.value !== '__skip__')
    assert.ok(option, `Missing flow option for ${sourceCard}`)
    return session.resolveChoice(0, option.value)
  }

  try {
    const occupations = acceptFlow(session.takeAction(0, 'house-redevelopment'), 'C028_TeachersDesk')
    assert.ok(getChoiceOptions(occupations).some(o => o.value === 'A096_TaskArtisan'))
    const payments = acceptFlow(session.resolveChoice(0, 'A096_TaskArtisan'), 'A096_TaskArtisan')
    const foodPayment = getChoiceOptions(payments).find(o =>
      o.effectPreview?.kind === 'payment' && o.effectPreview.resourcesPaid?.food === 1)
    assert.ok(foodPayment)
    const selection = session.resolveChoice(0, foodPayment.value)
    assert.equal(selection.ok, true, selection.error)
    assert.ok(selection.interaction.stateId === 'wait')
    assert.equal(selection.interaction.sourceCard, 'A003_PaperKnife')
    assert.ok(selection.interaction.request.kind === 'selection')
    assert.equal(selection.interaction.request.selection?.kind, 'occupation-hand')
    assert.deepEqual(selection.interaction.request.selection?.selectableCards, candidates)
    return session
  } catch (error) {
    session.dispose()
    throw error
  }
}
