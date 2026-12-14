import { describe, expect, it, onTestFinished } from 'vitest'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import { positionKey } from '../../shared/domain/farm'
import { createWorkSession } from './_helpers/session-fixtures'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const TREE = 'D116_TreeInspector'
const FIXED = 'C162_ForestOwner'
const CUTTER = 'A116_WoodCutter'
const BAKER = 'B108_OvenFiringBoy'
const SLICER = 'D039_TruffleSlicer'

const setup = (space: string, card: string, actor = 0) => {
  const session = createWorkSession({
    seed: 2254,
    options: { playerCount: space === FIXED ? 4 : 2 },
    configure(state) {
      state.round = 9
      state.currentPlayerIndex = actor
      state.players[0]!.occupationPlayed = [space === FIXED ? FIXED : TREE]
      const player = state.players[actor]!
      if (card === SLICER) {
        player.minorPlayed = [card]
        player.resources.boar = 1
        player.houseAnimals = { [positionKey(player.roomTiles[0]!)]: 'boar' }
      } else {
        player.occupationPlayed.push(card)
      }
      if (card === BAKER) {
        player.improvements = ['Major_Fireplace1']
        takeMajorImprovementFromSupply(state, 'Major_Fireplace1')
      }
      Object.assign(player.resources, { wood: 0, food: 1, grain: 1 })
    },
  })
  onTestFinished(() => session.dispose())
  if (space !== FIXED) session.state.actionSpaces.find(s => s.id === space)!.resources.wood = 3
  return session
}

describe.each(['forest', TREE])('wood accumulation space use on %s', space => {
  it('A116 adds one wood to the three collected', () => {
    const response = setup(space, CUTTER).takeAction(0, space)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.wood).toBe(4)
  })

  it.each([BAKER, SLICER])('%s offers its optional benefit before collection', card => {
    const session = setup(space, card)
    const offer = session.takeAction(0, space)
    expect(offer.interaction).toMatchObject({ sourceCard: card, request: { kind: 'choice' } })
    expect(offer.state.players[0]!.resources.wood).toBe(0)
    const response = resolveNonSkipChoice(session, offer)
    expect(response.ok, response.error).toBe(true)
    const player = response.state.players[0]!
    if (card === BAKER) {
      expect(player.resources).toMatchObject({ grain: 0, food: 3, wood: 3 })
    } else {
      expect(player.resources).toMatchObject({ food: 0, wood: 3 })
      expect(player.cardStates[SLICER]?.counters?.bonusVp).toBe(1)
    }
  })
})

it.each([CUTTER, BAKER, SLICER])('fixed wood from C162 does not trigger %s', card => {
  const response = setup(FIXED, card).takeAction(0, FIXED)
  expect(response.ok, response.error).toBe(true)
  expect(response.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(response.state.players[0]!.resources).toMatchObject({ wood: 4, food: 1, grain: 1 })
})

it('A116 does not grant access to another player’s Tree Inspector', () => {
  const session = setup(TREE, CUTTER, 1)
  expect(session.takeAction(1, TREE).ok).toBe(false)
  expect(session.state.players[1]!.resources.wood).toBe(0)
  expect(session.state.actionSpaces.find(s => s.id === TREE)!.resources.wood).toBe(3)
})
