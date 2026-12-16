import { expect, it, onTestFinished } from 'vitest'
import { writeCardExtraData } from '../../shared/cards/helpers/card-state'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { sessionOptions } from './_helpers/card-regression-session'
import { advanceMoorAuditToRound, playMoorAuditMinor, setupMoorAudit } from './_helpers/moor-rules-audit'

const sunrise = 'CWM049_SunriseAdmirer'
const extension = 'M050_FarmExtension'
const storehouse = 'CWM047_StorehouseMinder'
const joinery = 'Major_Joinery'
const pottery = 'Major_Pottery'
const basketmaker = 'Major_Basket'
const nursery = 'CWM104_ReedNursery'

const east = [{ row: 0, col: 5 }, { row: 1, col: 5 }]
const north = [{ row: -1, col: 3 }, { row: -1, col: 4 }]

it.each([
  { tiles: east, fields: [], expected: east },
  { tiles: east, fields: [{ row: 0, col: 4 }], expected: [east[0]!] },
  { tiles: north, fields: [], expected: [0, 1, 2, -1].map(row => ({ row, col: 4 })) },
  { tiles: east, fields: east, expected: [] },
])('Sunrise Admirer plows only legal tiles in the extended east column for $tiles with $fields', ({ tiles, fields, expected }) => {
  const session = setupMoorAudit(2, 5)
  onTestFinished(() => session.dispose())
  const owner = session.state.players[0]!
  owner.occupationPlayed = [sunrise]
  writeCardExtraData(owner, sunrise, 'playedRound', 5)
  expect(playMoorAuditMinor(session, extension).ok).toBe(true)
  const expanded = session.commitSelectionChoice(0, { positions: tiles })
  expect(expanded.ok, expanded.error).toBe(true)
  const next = session.state.players[0]!
  next.fields = fields.map(tile => ({ ...tile, stacks: [] }))
  const beforeFood = next.resources.food
  const offer = advanceMoorAuditToRound(session, 6)
  expect(offer.interaction).toMatchObject({ stateId: 'wait', sourceCard: sunrise })
  const choices = sessionOptions(offer).map(option => option.value)
  if (!expected.length) {
    expect(choices).toEqual(['discard'])
    const discarded = session.resolveChoice(0, 'discard')
    expect(discarded.ok, discarded.error).toBe(true)
    expect(discarded.state.players[0]!.occupationPlayed).not.toContain(sunrise)
    expect(discarded.state.players[0]!.resources.food).toBe(beforeFood)
    return
  }
  expect(choices).toContain('plow')
  const plow = session.resolveChoice(0, 'plow')
  expect(plow.interaction).toMatchObject({
    stateId: 'wait',
    request: { kind: 'farm-select', farm: { farmType: 'plow', selectableTiles: expected } },
  })
  const outside = { row: 1, col: 3 }
  expect(session.commitSelectionChoice(0, { tile: outside }).ok).toBe(false)
  const plowed = session.commitSelectionChoice(0, { tile: expected[0]! })
  expect(plowed.ok, plowed.error).toBe(true)
  expect(plowed.state.players[0]!.fields).toContainEqual({ ...expected[0], stacks: [] })
  expect(plowed.state.players[0]!.resources.food).toBe(beforeFood - 2)
})

it.each([true, false])('only a played Storehouse Minder adds stored materials to the three workshops, played=%s', played => {
  const session = mixedSession(14, (state, owner) => {
    owner.occupationPlayed = played ? [storehouse] : []
    if (!played) owner.occupationHand = [storehouse]
    owner.cardStates[storehouse] = { counters: { wood: 1, clay: 1, reed: 1 } }
    Object.assign(owner.resources, { wood: 2, clay: 2, reed: 1 })
    for (const card of [joinery, pottery, basketmaker]) {
      takeMajorImprovementFromSupply(state, card)
      owner.improvements.push(card)
    }
  })
  const response = session.getState()
  expect([joinery, pottery, basketmaker].map(card => bonusScore(response, card))).toEqual(played ? [1, 1, 1] : [0, 0, 0])
  expect(response.state.players[0]!.resources).toMatchObject({ wood: 2, clay: 2, reed: 1 })
  expect(response.state.players[0]!.cardStates[storehouse]?.counters).toMatchObject({ wood: 1, clay: 1, reed: 1 })
})

it('shares stored wood across two Joineries and does not let it buy a stable or fund other scoring cards', () => {
  const joineryCopy = 'Major_Joinery2'
  const session = mixedSession(14, (state, owner) => {
    owner.occupationPlayed = [storehouse]
    owner.minorPlayed = [nursery]
    owner.cardStates[storehouse] = { counters: { wood: 3, reed: 2 } }
    Object.assign(owner.resources, { wood: 0, reed: 0 })
    for (const card of [joinery, joineryCopy]) {
      takeMajorImprovementFromSupply(state, card)
      owner.improvements.push(card)
    }
  }, 6)
  const score = session.getState()
  expect(bonusScore(score, joinery) + bonusScore(score, joineryCopy)).toBe(1)
  expect(bonusScore(score, nursery)).toBe(0)
  const rejected = session.takeAction(0, 'farm-expansion')
  expect(rejected.ok).toBe(false)
  expect(rejected.state.players[0]!.stableTiles).toEqual([])
  expect(rejected.state.players[0]!.cardStates[storehouse]?.counters).toMatchObject({ wood: 3, reed: 2 })
})
