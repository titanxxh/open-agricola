import { expect, it, onTestFinished } from 'vitest'
import { getCardStack } from '../../shared/cards/helpers/card-state'
import { collectCardsAs } from '../../shared/cards/helpers/card-type'
import { getAvailableMajorImprovementIds, takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { projectPlayedCardChronology } from '../../shared/projections/played-card-chronology'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { GameSession } from '../game/authoritative-session'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveTriggerIfPresent } from './_helpers/trigger-select'
import { confirmTurns } from './_helpers/classic-fl'

const kindling = 'CWM093_Kindling'
const ambition = 'E024_Ambition'
const scholar = 'B097_Scholar'
const clerk = 'D173_TownClerk'
const housemaster = 'B153_Housemaster'
const barn = 'A006_StorageBarn'
const fireplace = 'Major_Fireplace1'
const extraFireplace = 'Major_Fireplace3'
const hearth = 'Major_CookingHearth1'
const farmBuilding = 'C043_FarmBuilding'
const sower = 'C115_Sower'
const huntsman = 'E165_MasterHuntsman'
const saddler = 'E128_Saddler'
const almanac = 'E018_SeedAlmanac'
const hat = 'C052_HuntsmansHat'
const ovenSite = 'A027_OvenSite'

const offerBuild = (session: GameSession, space: string, card: string) => {
  let pending = session.takeAction(0, space)
  if (!sessionOptions(pending).some(option => option.value === card)) {
    pending = resolveNonSkipChoice(session, pending)
  }
  expect(sessionOptions(pending).some(option => option.value === card)).toBe(true)
  return pending
}

const build = (session: GameSession, space: string, card: string) => {
  offerBuild(session, space, card)
  const bought = session.resolveChoice(0, card)
  expect(bought.ok, bought.error).toBe(true)
  return bought
}

it.each([
  { card: fireplace, space: 'meeting-place', seats: 2, cost: 1, ownedType: 'minor' },
  { card: hearth, space: 'meeting-place', seats: 2, cost: 3, ownedType: 'minor' },
  { card: extraFireplace, space: 'meeting-place', seats: 6, cost: 3, ownedType: 'minor' },
  { card: fireplace, space: 'major-improvement', seats: 2, cost: 1, ownedType: 'major' },
])('builds $card on $space as $ownedType for $cost clay', ({ card, space, seats, cost, ownedType }) => {
  const session = mixedSession(4, (state, player, opponent) => {
    player.minorPlayed = [kindling]
    player.occupationPlayed = [housemaster]
    player.resources.clay = 8
    takeMajorImprovementFromSupply(state, 'Major_Well')
    player.improvements.push('Major_Well')
    opponent.occupationPlayed = [clerk]
    revealSpace(state, 'major-improvement')
    if (seats === 6) {
      for (const id of [fireplace, 'Major_Fireplace2']) {
        takeMajorImprovementFromSupply(state, id)
        opponent.improvements.push(id)
      }
    }
  }, seats)
  const bought = build(session, space, card)
  const owner = bought.state.players[0]!
  expect(owner.improvements).toContain(card)
  expect(owner.resources.clay).toBe(8 - cost)
  expect(getAvailableMajorImprovementIds(bought.state)).not.toContain(card)
  expect(session.withCtx(() => collectCardsAs(owner, ownedType))).toContain(card)
  expect(session.withCtx(() => collectCardsAs(owner, ownedType === 'minor' ? 'major' : 'minor'))).not.toContain(card)
  expect(bought.state.events.find(event => event.type === 'card.played' && event.cardId === card))
    .toMatchObject({ cardType: ownedType })
  expect(bought.state.players[1]!.cardStates[clerk]?.counters?.food ?? 0).toBe(ownedType === 'major' ? 1 : 0)
  const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))))
  onTestFinished(() => restored.dispose())
  const response = restored.getState()
  expect(projectPlayedCardChronology(response.state, response.state.players[0]!)).toContain(`${ownedType}:${card}`)
  expect(response.scores[0]!.categories.find(category => category.key === 'cards')!.entries)
    .toContainEqual(expect.objectContaining({ cardId: card, cardType: ownedType, score: 1 }))
  expect(response.scores[0]!.categories.find(category => category.key === 'cardBonusVp')!.entries)
    .toContainEqual(expect.objectContaining({ cardId: housemaster, score: ownedType === 'major' ? 1 : 2 }))
})

it.each([
  { space: 'meeting-place', scheduledRounds: [], reed: [], boar: 0, plow: almanac },
  { space: 'major-improvement', scheduledRounds: [5, 6, 7], reed: ['reed'], boar: 1, plow: saddler },
])('uses the finished Fireplace type for improvement reactions on $space', ({ space, scheduledRounds, reed, boar, plow }) => {
  const session = mixedSession(4, (state, player) => {
    player.minorPlayed = [kindling, farmBuilding, almanac]
    player.occupationPlayed = [sower, huntsman, saddler]
    player.resources.clay = 8
    player.resources.boar = 0
    player.stableTiles = [{ row: 0, col: 1 }]
    revealSpace(state, 'major-improvement')
  })
  let response = build(session, space, fireplace)
  if (space === 'major-improvement') {
    for (const card of [farmBuilding, sower, huntsman]) {
      response = resolveTriggerIfPresent(session, response, card)
    }
  }
  const interaction = response.interaction
  if (interaction.stateId === 'wait' && interaction.request.kind === 'animal-reorg') {
    response = session.resolveChoice(interaction.playerIndex, 'confirm', { zones: interaction.request.zones })
    expect(response.ok, response.error).toBe(true)
  }
  response = resolveTriggerIfPresent(session, response, plow)
  expect(response.interaction).toMatchObject({ stateId: 'wait', sourceCard: plow, request: { kind: 'choice' } })
  const owner = response.state.players[0]!
  expect(response.state.futureMeeples.filter(entry => entry.cardId === farmBuilding).map(entry => entry.round)).toEqual(scheduledRounds)
  expect(getCardStack(owner, sower)).toEqual(reed)
  expect(owner.resources.boar).toBe(boar)
})

it.each([
  { played: [kindling, ambition], chosen: 'minor' },
  { played: [kindling, ambition], chosen: 'major' },
  { played: [ambition, kindling], chosen: 'minor' },
  { played: [ambition, kindling], chosen: 'major' },
] as const)('offers both routes with $played and builds as $chosen', ({ played, chosen }) => {
  const session = mixedSession(6, (_state, player) => {
    player.minorPlayed = [...played]
    player.occupationPlayed = [huntsman, 'A087_Conservator']
    Object.assign(player.resources, { clay: 8, boar: 0 })
    player.stableTiles = [{ row: 0, col: 1 }]
  }, 5)
  let response = session.takeAction(0, 'meeting-place')
  if (!sessionOptions(response).some(option => option.value === fireplace)) {
    response = resolveNonSkipChoice(session, response)
  }
  const majorChoice = `major:${fireplace}`
  const options = sessionOptions(response).filter(option => [fireplace, majorChoice].includes(option.value))
  expect(options).toHaveLength(2)
  expect(options).toEqual(expect.arrayContaining([
    expect.objectContaining({
      value: fireplace,
      improvementPurchase: { sourceKind: 'major', cardType: 'minor' },
      descriptionPreview: expect.objectContaining({ labelKey: 'platform.minor' }),
      effectPreview: expect.objectContaining({ resourcesPaid: expect.objectContaining({ clay: 1 }) }),
    }),
    expect.objectContaining({
      value: majorChoice,
      improvementPurchase: { sourceKind: 'major', cardType: 'major' },
      descriptionPreview: expect.objectContaining({ labelKey: 'ui.encyclopedia.types.major' }),
      effectPreview: expect.objectContaining({ resourcesPaid: expect.objectContaining({ clay: 1 }) }),
    }),
  ]))
  let converted = false
  const snapshot = JSON.stringify(serializeSessionSnapshot(session.state, session), (_key, value) => {
    if (!value?.improvementPurchase) return value
    const { improvementPurchase, ...option } = value
    if (improvementPurchase.sourceKind === 'major' && improvementPurchase.cardType === 'minor') {
      converted ||= option.value === fireplace
      return { ...option, buildAsMinor: true }
    }
    return option
  })
  expect(converted).toBe(true)
  const restored = new GameSession(rehydrateState(JSON.parse(snapshot)))
  onTestFinished(() => restored.dispose())
  response = restored.resolveChoice(0, chosen === 'minor' ? fireplace : majorChoice)
  expect(response.ok, response.error).toBe(true)
  const interaction = response.interaction
  if (interaction.stateId === 'wait' && interaction.request.kind === 'animal-reorg') {
    response = restored.resolveChoice(0, 'confirm', { zones: interaction.request.zones })
    expect(response.ok, response.error).toBe(true)
  }
  expect(response.state.players[0]!.resources).toMatchObject({ clay: 7, boar: chosen === 'major' ? 1 : 0 })
  expect(response.state.events.find(event => event.type === 'card.played' && event.cardId === fireplace))
    .toMatchObject({ cardType: chosen })
})

it.each([
  { space: 'meeting-place', played: [ambition], cardType: 'major', cost: 2 },
  { space: 'meeting-place', played: [kindling], cardType: 'minor', cost: 1 },
  { space: 'major-improvement', played: [ambition, kindling], cardType: 'major', cost: 1 },
])('offers only the $cardType route with $played on $space for $cost clay', ({ space, played, cardType, cost }) => {
  const session = mixedSession(6, (state, player) => {
    player.minorPlayed = played
    player.resources.clay = 8
    revealSpace(state, 'major-improvement')
  })
  const pending = offerBuild(session, space, fireplace)
  expect(sessionOptions(pending).filter(option => option.value.endsWith(fireplace))).toEqual([
    expect.objectContaining({ value: fireplace, improvementPurchase: { sourceKind: 'major', cardType } }),
  ])
  if (cardType === 'minor') {
    const rejected = session.resolveChoice(0, `major:${fireplace}`)
    expect(rejected.ok).toBe(false)
    expect(rejected.state.players[0]!.resources.clay).toBe(8)
    expect(getAvailableMajorImprovementIds(rejected.state)).toContain(fireplace)
  }
  const response = session.resolveChoice(0, fireplace)
  expect(response.ok, response.error).toBe(true)
  const owner = response.state.players[0]!
  expect(owner.resources.clay).toBe(8 - cost)
  expect(owner.improvementTypeOverrides?.[fireplace] ?? 'major').toBe(cardType)
  expect(owner.stats.totalMinorBuilt).toBe(cardType === 'minor' ? 1 : 0)
  expect(owner.stats.totalMajorBuilt).toBe(cardType === 'major' ? 1 : 0)
  expect(response.state.events.find(event => event.type === 'card.played' && event.cardId === fireplace))
    .toMatchObject({ cardType })
})

it.each(['minor', 'major'] as const)('resumes a retained Hearth payment with %s identity', cardType => {
  const session = mixedSession(4, (state, player) => {
    player.minorPlayed = [kindling, ambition]
    player.improvements = [fireplace]
    player.improvementTypeOverrides = { [fireplace]: 'minor' }
    player.resources.clay = 8
    takeMajorImprovementFromSupply(state, fireplace)
  })
  const choice = cardType === 'major' ? `major:${hearth}` : hearth
  offerBuild(session, 'meeting-place', choice)
  const pending = session.resolveChoice(0, choice)
  expect(pending.interaction).toMatchObject({ stateId: 'wait', promptKey: 'prompt.selectPayment' })
  const returnFireplace = sessionOptions(pending).find(option => option.labelParams?.cardUsed === fireplace)
  expect(returnFireplace).toBeDefined()

  let converted = false
  const snapshot = JSON.stringify(serializeSessionSnapshot(session.state, session), (key, value) => {
    if (key !== 'improvementCommit') return value
    expect(value.purchase).toEqual({ sourceKind: 'major', cardType })
    const { purchase, ...commit } = value
    converted = true
    return { ...commit, kind: purchase.sourceKind, ...(cardType === 'minor' ? { buildAsMinor: true } : {}) }
  })
  expect(converted).toBe(true)
  const restored = new GameSession(rehydrateState(JSON.parse(snapshot)))
  onTestFinished(() => restored.dispose())
  const response = restored.resolveChoice(0, returnFireplace!.value)
  expect(response.ok, response.error).toBe(true)
  const owner = response.state.players[0]!
  expect(owner.improvements).toEqual([hearth])
  expect(owner.improvementTypeOverrides?.[fireplace]).toBeUndefined()
  expect(owner.improvementTypeOverrides?.[hearth] ?? 'major').toBe(cardType)
  expect(owner.resources.clay).toBe(8)
  expect(getAvailableMajorImprovementIds(response.state)).toContain(fireplace)
  expect(response.state.events.find(event => event.type === 'card.played' && event.cardId === hearth))
    .toMatchObject({ cardType })
})

it.each([1, 2, 3, 4, 5])('enters six-player Improvement in round %i without a playable minor in hand', round => {
  const session = mixedSession(round, (_state, player) => {
    player.minorPlayed = [kindling]
    player.minorHand = [hat]
    Object.assign(player.resources, { clay: 3, reed: 2, wood: 5 })
  }, 6)
  const space = 'improvement-6'
  const response = build(session, space, fireplace)
  expect(response.state.players[0]!.resources.clay).toBe(2)
  expect(response.state.events.find(event => event.type === 'card.played' && event.cardId === fireplace))
    .toMatchObject({ cardType: round < 5 ? 'minor' : 'major' })
})

it.each([0, 3])('keeps the early six-player Improvement unavailable without an eligible candidate at %i clay', clay => {
  const session = mixedSession(4, (_state, player) => {
    player.minorPlayed = clay === 0 ? [kindling] : []
    player.minorHand = [hat]
    Object.assign(player.resources, { clay, reed: 2 })
  }, 6)
  const rejected = session.takeAction(0, 'improvement-6')
  expect(rejected.ok).toBe(false)
  expect(rejected.state.actionSpaces.find(space => space.id === 'improvement-6')?.takenBy).toEqual([])
})

it.each([false, true])('a fireplace built through Kindling satisfies the Hat, also owns a hearth=%s', ownHearth => {
  const session = mixedSession(6, (state, player) => {
    player.minorPlayed = [kindling]
    player.minorHand = [hat, ovenSite]
    if (ownHearth) {
      takeMajorImprovementFromSupply(state, hearth)
      player.improvements = [hearth]
    }
    Object.assign(player.resources, { clay: 8, reed: 1 })
    revealSpace(state, 'major-improvement')
  })
  const built = build(session, 'meeting-place', fireplace)
  expect(built.state.players[0]!.improvementTypeOverrides?.[fireplace]).toBe('minor')
  confirmTurns(session, built)
  confirmTurns(session, session.takeAction(1, 'forest'))
  const pending = session.takeAction(0, 'major-improvement')
  expect(sessionOptions(pending).some(option => option.value === hat)).toBe(true)
  expect(sessionOptions(pending).some(option => option.value === ovenSite)).toBe(ownHearth)
  const bought = session.resolveChoice(0, hat)
  expect(bought.ok, bought.error).toBe(true)
  expect(bought.state.players[0]!.minorPlayed).toContain(hat)
  expect(bought.state.players[0]!.resources.reed).toBe(0)
})

it.each([
  { owned: 'A060_OrientalFireplace', hand: [], eligible: true },
  { owned: 'Major_ClayOven', hand: [], eligible: false },
  { owned: null, hand: ['A060_OrientalFireplace'], eligible: false },
])('checks owned cookery capabilities for the Hat with $owned and hand $hand', ({ owned, hand, eligible }) => {
  const session = mixedSession(6, (state, player) => {
    player.minorHand = [hat, ...hand]
    Object.assign(player.resources, { clay: 8, reed: 1 })
    if (owned === 'A060_OrientalFireplace') player.minorPlayed = [owned]
    if (owned === 'Major_ClayOven') {
      takeMajorImprovementFromSupply(state, owned)
      player.improvements = [owned]
    }
    revealSpace(state, 'major-improvement')
  })
  const pending = session.takeAction(0, 'major-improvement')
  expect(pending.ok, pending.error).toBe(true)
  expect(sessionOptions(pending).some(option => option.value === hat)).toBe(eligible)
  expect(session.resolveChoice(0, hat).ok).toBe(eligible)
})

it('Scholar can play a minor from hand but cannot build a fireplace with Kindling', () => {
  const session = mixedSession(8, (state, player) => {
    player.minorPlayed = [kindling]
    player.occupationPlayed = [scholar]
    player.minorHand = [barn, 'A012_DrinkingTrough']
    player.houseType = 'stone'
    player.resources.wood = 4
    player.resources.clay = 8
    for (const seat of state.players) markAllWorkersUsed(state, seat)
  }, 4)
  const start = resolveNonSkipChoice(session, session.performRoundEnd())
  const play = sessionOptions(start).find(option => option.labelKey === 'actions.improvement.name')
  const choice = play ? session.resolveChoice(0, play.value) : start
  expect(sessionOptions(choice).map(option => option.value), JSON.stringify(choice.interaction)).toContain(barn)
  expect(sessionOptions(choice).map(option => option.value)).not.toContain(fireplace)
  expect(session.resolveChoice(0, fireplace).ok).toBe(false)
  const played = session.resolveChoice(0, barn)
  expect(played.ok, played.error).toBe(true)
  expect(played.state.players[1]!.minorHand).toContain(barn)
  expect(played.state.players[0]!.resources.clay).toBe(8)
})
