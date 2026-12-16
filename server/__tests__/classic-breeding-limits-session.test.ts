import { describe, expect, it } from 'vitest'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { mixedSession } from './_helpers/classic-mixed-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const shepherd = 'CE203_Shepherd'
const keeper = 'CWM034_LivestockKeeper'
const ram = 'CWM102_Ram'
const table = 'CFL013_GiftTable'

function harvest(sheep: number, occupations: string[], extra?: string) {
  const session = mixedSession(7, (state, player) => {
    player.occupationPlayed = occupations
    player.minorPlayed = extra ? [extra] : []
    if (extra === table) player.cardStates[table] = { counters: { held: 1 } }
    player.resources.sheep = sheep + Number(extra === table)
    player.stableTiles = [{ row: 0, col: 1 }]
    player.pastures = [{
      id: 'pasture-1', tiles: [{ row: 0, col: 1 }, { row: 0, col: 2 }],
      animalType: 'sheep', animalCount: sheep,
    }]
    player.fenceSegments = ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-3'].map(edge => ({
      edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id },
    }))
    for (const p of state.players) markAllWorkersUsed(state, p)
  })
  let r = session.performRoundEnd()
  for (let step = 0; step < 6 && r.interaction.stateId === 'wait'; step++) {
    const options = sessionOptions(r)
    const feedRam = options.find(o => o.sourceCard === ram && o.value.includes('pay'))
    if (feedRam) r = session.resolveChoice(0, feedRam.value)
    else if (options.length === 1 && options[0]!.value === '__skip__') r = session.resolveChoice(0, '__skip__')
    else break
  }
  expect(r.ok, r.error).toBe(true)
  return { session, r }
}

describe('Livestock Keeper checks breedable parents before offering a payment', () => {
  it('offers the payment for a sheep with a fed Ram', () => {
    const { session, r } = harvest(1, [keeper], ram)
    expect(sessionOptions(r).some(o => o.sourceCard === keeper)).toBe(true)
    const born = resolveNonSkipChoice(session, r)
    expect(born.state.players[0]!.resources).toMatchObject({ sheep: 3, food: 4 })
  })

  it('does not charge for pairing a sheep with an unbreedable Gift Table sheep', () => {
    const { r } = harvest(1, [keeper], table)
    expect(sessionOptions(r).some(o => o.sourceCard === keeper)).toBe(false)
    expect(r.state.players[0]!.resources).toMatchObject({ sheep: 2, food: 6 })
  })

  it.each([true, false])('keeps the same litter for either occupation order, Shepherd first=%s', first => {
    const { session, r } = harvest(4, first ? [shepherd, keeper] : [keeper, shepherd])
    const born = resolveNonSkipChoice(session, r)
    expect(born.state.players[0]!.resources).toMatchObject({ sheep: 7, food: 5 })
  })

  it('still allows declining the additional offspring', () => {
    const { session, r } = harvest(4, [shepherd, keeper])
    expect(sessionOptions(r).map(option => option.value)).toContain('__skip__')
    const declined = session.resolveChoice(0, '__skip__')
    expect(declined.ok).toBe(true)
    expect(declined.state.players[0]!.resources).toMatchObject({ sheep: 6, food: 6 })
  })
})
