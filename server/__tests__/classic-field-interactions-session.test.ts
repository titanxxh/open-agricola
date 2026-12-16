import { describe, expect, it } from 'vitest'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { playOccupation, sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { confirmTurns } from './_helpers/classic-fl'

const tree = 'CWM058_AppleTree'
const ground = 'CWM040_Permaculturist'
const school = 'CWM078_FarmSchool'
const rotator = 'CWM014_CropRotator'
const target = { row: 0, col: 2 }

describe('crop markers and sowing sites', () => {
  it.each([true, false])('rotates only the emptied field with Permaculturist, accept=%s', (accept) => {
    const session = mixedSession(4, (_state, player) => {
      player.occupationPlayed = [ground]
      player.occupationHand = [rotator]
      player.resources.grain = 1
      player.fields = [{ ...target, stacks: [{ kind: 'vegetable', remaining: 1 }] }]
    })
    const offer = playOccupation(session, rotator)
    expect(sessionOptions(offer).some(o => o.sourceCard === rotator)).toBe(true)
    const result = accept ? resolveNonSkipChoice(session, offer) : session.resolveChoice(0, '__skip__')
    expect(result.ok).toBe(true)
    const player = result.state.players[0]!
    expect(player.fields[0]!.stacks).toEqual(accept ? [{ kind: 'grain', remaining: 3 }] : [])
    expect(player.resources).toMatchObject({ grain: accept ? 0 : 1, vegetable: 1 })
    expect(player.farmyardSpaceStates ?? []).toEqual([])
  })

  it.each([true, false])('Roll-Over Plow counts planted fields but protects Apple Tree, tree=%s', (apple) => {
    const session = mixedSession(4, (_state, player) => {
      player.minorPlayed = ['C018_RollOverPlow']
      if (apple) {
        player.minorPlayed.push(tree)
        player.cardStates[tree] = { extraData: { field: '0-2' } }
      }
      player.fields = [
        { ...target, stacks: [{ kind: apple ? 'wood' : 'grain', remaining: 1 }] },
        { row: 0, col: 3, stacks: [{ kind: 'vegetable', remaining: 1 }] },
        { row: 0, col: 4, stacks: [{ kind: 'grain', remaining: 1 }] },
      ]
    })
    const offer = session.takeAnytimeAction(0, 'C18-roll-over-plow-anytime')
    expect(offer.ok).toBe(true)
    const attempt = session.commitSelectionChoice(0, { positions: [target] })
    expect(attempt.ok).toBe(!apple)
    if (apple) {
      expect(attempt.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'wood', remaining: 1 }])
      expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }] }).ok).toBe(true)
    }
  })
})

describe('Farm School counts harvested goods separately from fields', () => {
  it.each([ground, 'M111_NoTillFarming', 'none'])('harvesting a vegetable and a crop from %s', source => {
    const session = mixedSession(4, (state, player) => {
      player.minorPlayed = [school]
      player.occupationPlayed = ['A088_HedgeKeeper']
      if (source === ground) player.occupationPlayed.push(ground)
      if (source === 'M111_NoTillFarming') player.minorPlayed.push(source)
      player.occupationHand = ['CWM006_Borrower']
      player.fields = [{ ...target, stacks: [{ kind: 'vegetable', remaining: 1 }] }]
      player.resources.grain = 1
      revealSpace(state, 'grain-utilization')
    })
    if (source !== 'none') {
      const start = session.takeAction(0, 'grain-utilization')
      const sow = sessionOptions(start).find(o => o.value.includes('sow'))
      if (sow) expect(session.resolveChoice(0, sow.value).ok).toBe(true)
      const result = session.commitSelectionChoice(0, { crops: [{ row: 1, col: 3, crop: 'grain' }] })
      expect(result.ok).toBe(true)
      confirmTurns(session, result)
    }
    for (const player of session.state.players) markAllWorkersUsed(session.state, player)
    const harvest = session.performRoundEnd()
    expect(harvest.ok).toBe(true)
    expect(sessionOptions(harvest).some(o => o.sourceCard === school)).toBe(source !== 'none')
    if (source !== 'none') {
      expect(harvest.state.harvestReapSummary?.[session.state.players[0]!.id]).toMatchObject({
        grainFields: 0, vegetableFields: 1, resources: { grain: 1, vegetable: 1 },
      })
      const played = resolveNonSkipChoice(session, harvest)
      expect(played.state.players[0]!.occupationPlayed).toContain('CWM006_Borrower')
    }
  })
})
