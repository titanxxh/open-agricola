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

const kindling = 'CWM093_Kindling'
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

const build = (session: GameSession, space: string, card: string) => {
  let pending = session.takeAction(0, space)
  if (!sessionOptions(pending).some(option => option.value === card)) {
    pending = resolveNonSkipChoice(session, pending)
  }
  expect(sessionOptions(pending).some(option => option.value === card)).toBe(true)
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
