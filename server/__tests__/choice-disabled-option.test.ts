import { describe, expect, it, beforeEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { Occupation } from '../../shared/cards/registry-display'
import { registerAdHocOccupation } from '../../shared/cards/registry-runtime'
import { setWorkersAtHome } from '../../shared/domain/player'
import type { ActionFlow } from '../../shared/contract/types'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

const TEST_CARD_ID = '__TEST_DISABLED_OPTION_CARD__'

const buildTestOnBuyFlow = (): ActionFlow => ({
  type: 'xor',
  children: [
    { type: 'leaf', actionId: 'gain', sourceCard: TEST_CARD_ID, params: { wood: 1 } },
    { type: 'leaf', actionId: 'gain', sourceCard: TEST_CARD_ID, params: { clay: 1 } },
  ],
})

const testCard = new Occupation({
  id: TEST_CARD_ID,
  name: 'Test Disabled Option Card',
  deck: 'X',
  number: 9998,
  desc: ['Test card for disabled option guard.'],
  cost: {},
  players: '1+',
})

let occupationRegistered = false

beforeEach(() => {
  if (!occupationRegistered) {
    registerAdHocOccupation(testCard)
    occupationRegistered = true
  }
})

const makeSession = () => {
  const session = new GameSession(undefined, undefined, { playerCount: 4 })
  stabilizeRandomHands(session.state.players)
  session.withCtx(() => requireActiveCardRegistry('choice-disabled-option').setEffect({
    id: TEST_CARD_ID,
    onBuy: () => buildTestOnBuyFlow(),
  }))
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = 1
  const player = state.players[0]!
  setWorkersAtHome(state, player, 2)
  player.occupationHand = [TEST_CARD_ID]
  player.resources.food = 10
  state.players[1]!.workersAvailable = 2
  session.loadState(state)
  return session
}

describe('disabled option in pending choice', () => {
  it('rejects resolveChoice when chosen option is marked disabled: true', () => {
    const session = makeSession()

    let resp = session.takeAction(0, 'lessons')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return

    const firstOption = resp.interaction.request.options[0]!
    expect(firstOption).toBeDefined()

    const composite = session.getEngineStack().peekPendingChoiceFromComposite()!
    composite.options[0]!.disabled = true

    resp = session.resolveChoice(0, firstOption.value)
    expect(resp.ok).toBe(false)
    expect(resp.error).toBe('choice disabled')
  })

  it('still allows resolveChoice on a non-disabled option when another is disabled', () => {
    const session = makeSession()

    let resp = session.takeAction(0, 'lessons')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return

    const firstOption = resp.interaction.request.options[0]!
    const secondOption = resp.interaction.request.options[1]!
    expect(firstOption).toBeDefined()
    expect(secondOption).toBeDefined()

    const composite = session.getEngineStack().peekPendingChoiceFromComposite()!
    composite.options[0]!.disabled = true

    resp = session.resolveChoice(0, secondOption.value)
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.request.kind : resp.interaction.stateId).toBe('confirm-next-player')
  })
})
