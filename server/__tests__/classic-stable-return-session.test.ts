import { expect, it, onTestFinished } from 'vitest'
import { addFarmyardExtension } from '../../shared/domain/farm-operations'
import { acceptMoorAuditChoice, setupMoorAudit } from './_helpers/moor-rules-audit'

const extension = 'M050_FarmExtension'
const extendedStable = { row: -1, col: 2 }
const originalStable = { row: 0, col: 1 }

it.each([
  ['CWM069_ChangingPlans', extendedStable, originalStable],
  ['CWM069_ChangingPlans', originalStable, extendedStable],
  ['CWM110_StorageShed', extendedStable, originalStable],
  ['CWM110_StorageShed', originalStable, extendedStable],
] as const)('%s returns the selected stable at %j', (card, selected, other) => {
  const session = setupMoorAudit(2, 10)
  onTestFinished(() => session.dispose())
  const owner = session.state.players[0]!
  owner.minorPlayed = [extension]
  owner.minorHand = [card]
  expect(addFarmyardExtension(owner, extension, [{ row: -1, col: 1 }, extendedStable])).toBe(true)
  owner.stableTiles = [extendedStable, originalStable]
  session.loadState(session.state)
  expect(session.takeAction(0, 'major-improvement').ok).toBe(true)
  let pending = session.resolveChoice(0, card)
  if (pending.interaction.stateId === 'wait' && pending.interaction.request.kind === 'choice') {
    pending = acceptMoorAuditChoice(session, pending)
  }
  expect(pending.interaction).toMatchObject({
    stateId: 'wait', request: { kind: 'selection', selection: { selectablePositions: expect.arrayContaining([selected, other]) } },
  })
  const returned = session.commitSelectionChoice(0, { positions: [selected] })
  expect(returned.ok, returned.error).toBe(true)
  expect(returned.state.players[0]!.stableTiles).toEqual([other])
})
