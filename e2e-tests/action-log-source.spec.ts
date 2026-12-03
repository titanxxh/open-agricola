// @covers client/components/board/
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import type { GameSyncPayload } from '../shared/contract/protocol/game'
import type { ReplaySegment } from '../shared/contract/protocol/replay'
import { browserRequestHeaders, BACKEND_URL, getJson, postJson } from './fixtures'
import { matrixVariant, sessionCovered } from './helpers/extended'

const CARD = 'B033_Mantlepiece'
const snapshot = async (request: APIRequestContext): Promise<GameSyncPayload> =>
  await getJson(request, `${BACKEND_URL}/api/game/state`)

const play = async (page: Page, request: APIRequestContext) => {
  await page.locator('[data-action-id="meeting-place"] button').first().click()
  await expect.poll(async () => (await snapshot(request)).interaction.stateId).toBe('wait')
  let state = await snapshot(request)
  for (let step = 0; step < 2 && !state.state.players[0]!.minorPlayed.includes(CARD); step++) {
    if (state.interaction.stateId !== 'wait' || state.interaction.request.kind !== 'choice') {
      throw new Error(`Expected improvement choice: ${JSON.stringify(state.interaction)}`)
    }
    const options = state.interaction.request.options
    const option = options.find(option => option.value === CARD)
      ?? options.find(option => option.value.startsWith('action-improvement-'))
    if (!option) throw new Error('Missing Mantlepiece option')
    state = await postJson(request, `${BACKEND_URL}/api/game/choice`, {
      playerIndex: state.interaction.playerIndex, value: option.value,
    })
    expect(state.ok).toBe(true)
  }
  expect(state.state.players[0]!.cardStates[CARD]?.counters?.bonusVp).toBe(1)
  await page.reload()
  await expect(page.locator('.game-layout')).toBeVisible()
  return state
}

for (const [locale, actionName] of [['en', 'Gain Bonus VP']] as const) {
  test(`new ${locale} bonus-vp logs stay singular across reload and distinct after undo`, async ({ page, request }) => {
    sessionCovered('server/__tests__/action-log-source-session.test.ts', 'client/app/__tests__/action-log-source.test.tsx')
    expect((await postJson(request, `${BACKEND_URL}/api/game/new-sandbox`, {
      seed: 1097, playerCount: 2, customCardIds: [],
    })).ok).toBe(true)
    const { state } = await snapshot(request)
    state.round = 13
    state.currentPlayerIndex = 0
    for (const player of state.players) {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
    }
    state.players[0]!.minorHand = [CARD]
    state.players[0]!.houseType = 'clay'
    state.players[0]!.resources.stone = 1
    expect((await postJson(request, `${BACKEND_URL}/api/game/load`, { state })).ok).toBe(true)
    await page.addInitScript(locale => localStorage.setItem('open-agricola-locale-v2', locale), locale)
    await page.goto('/?page=game&player=p1&embedded=1&devMode=1')
    await expect(page.locator('.game-layout')).toBeVisible()
    const first = await play(page, request)
    const rows = page.locator('.action-log__text').filter({ hasText: actionName })
    await expect(rows).toHaveCount(1)
    await page.reload()
    await expect(rows).toHaveCount(1)
    const oldTrigger = first.state.events.find(event => event.type === 'card.triggered' && event.cardId === CARD)!

    expect((await postJson(request, `${BACKEND_URL}/api/game/undo-action`)).ok).toBe(true)
    await page.reload()
    await expect(rows).toHaveCount(1)
    await expect(page.locator('.action-log__text--canceled').filter({ hasText: actionName })).toHaveCount(1)
    const second = await play(page, request)
    await expect(rows).toHaveCount(2)
    await expect(page.locator('.action-log__text--canceled').filter({ hasText: actionName })).toHaveCount(1)
    const newTrigger = second.state.events.find(event => event.type === 'card.triggered' && event.cardId === CARD)!
    expect(newTrigger.occurrenceId).not.toBe(oldTrigger.occurrenceId)
    expect(second.state.log.filter(log => log.key === 'log.cardTriggered' && log.params?.cardId === CARD))
      .toMatchObject([{ sourceEvent: { occurrenceId: newTrigger.occurrenceId, rowIndex: 0 } }])

    // A newly pinned completed archive must retain the relation in its Frame,
    // independently of Room History display metadata and current runtime objects.
    const completed = await request.post(`${BACKEND_URL}/api/test/replays/completed?replay=v1`, { headers: browserRequestHeaders(), data: { state: second.state } })
    expect(completed.status(), await completed.text()).toBe(201)
    const { roomId } = await completed.json() as { roomId: string }
    const segmentResponse = await request.get(`${BACKEND_URL}/api/v1/replays/${roomId}/segments/0`)
    expect(segmentResponse.ok()).toBe(true)
    const segment = await segmentResponse.json() as ReplaySegment
    const frame = segment.steps[0]!.frame
    expect(frame.events.find(event => event.occurrenceId === newTrigger.occurrenceId)).toBeDefined()
    expect(frame.log.find(log => log.key === 'log.cardTriggered' && log.params?.cardId === CARD)?.sourceEvent)
      .toEqual({ occurrenceId: newTrigger.occurrenceId, rowIndex: 0 })
  })
}

for (const [locale, expected] of [
  ['zh', '将本轮第 2 名工人放到了「运河船夫」上'],
  ['en', 'places a person on Canal Boatman (placement 2 this round)'],
] as const) {
  test(`card-held placement names the destination and ordinal in ${locale}`, matrixVariant(locale === 'zh'), async ({ page, request }) => {
    const fresh: GameSyncPayload = await postJson(request, `${BACKEND_URL}/api/game/new-sandbox`, {
      seed: 103, playerCount: 2, customCardIds: [],
    })
    expect(fresh.ok).toBe(true)
    const state = fresh.state
    for (const player of state.players) {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
    }
    state.currentPlayerIndex = 0
    state.players[0]!.occupationPlayed = ['D103_CanalBoatman']
    expect((await postJson(request, `${BACKEND_URL}/api/game/load`, { state })).ok).toBe(true)

    await page.addInitScript(lang => localStorage.setItem('open-agricola-locale-v2', lang), locale)
    await page.goto('/?page=game&player=p1&embedded=1&devMode=1')
    await page.locator('[data-action-id="fishing"] button').first().click()
    await page.locator('.interaction-bar [data-choice-value="__skip__"]').waitFor()
    await page.locator('.interaction-actions [data-choice-value]:not([data-choice-value="__skip__"])').click()
    const row = page.locator('.action-log__text').filter({ hasText: expected })
    await expect(row).toHaveCount(1)
    await expect(row.locator('.log-card-link')).toHaveText(locale === 'zh' ? '运河船夫' : 'Canal Boatman')
  })
}

test('Basket Chair names the original space and destination card in the log', async ({ page, request }) => {
  const cardId = 'C022_BasketChair'
  const fresh: GameSyncPayload = await postJson(request, `${BACKEND_URL}/api/game/new-sandbox`, {
    seed: 22, playerCount: 2, customCardIds: [],
  })
  expect(fresh.ok).toBe(true)
  const state = fresh.state
  state.currentPlayerIndex = 0
  for (const player of state.players) {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
  }
  state.players[0]!.minorHand = [cardId, 'C016_FieldFences']
  state.players[0]!.resources.reed = 1
  expect((await postJson(request, `${BACKEND_URL}/api/game/load`, { state })).ok).toBe(true)
  for (const [playerIndex, spaceId] of [[0, 'forest'], [1, 'day-laborer']] as const) {
    expect((await postJson(request, `${BACKEND_URL}/api/game/action`, { playerIndex, spaceId })).ok).toBe(true)
    expect((await postJson(request, `${BACKEND_URL}/api/game/choice`, { playerIndex, value: 'confirm' })).ok).toBe(true)
  }

  await page.addInitScript(() => localStorage.setItem('open-agricola-locale-v2', 'zh'))
  await page.goto('/?page=game&player=p1&embedded=1&devMode=1')
  await page.locator('[data-action-id="meeting-place"] button').first().click()
  const accept = page.locator('.interaction-actions [data-choice-value]:not([data-choice-value="__skip__"])')
  await accept.click()
  await page.locator(`[data-choice-value="${cardId}"]`).click()
  await page.getByRole('button', { name: /森林.*藤椅/ }).click()
  const row = page.locator('.action-log__text').filter({ hasText: '将一名工人从「森林」移到了「藤椅」上' })
  await expect(row).toHaveCount(1)
  await expect(row.locator('.log-card-link')).toHaveText('藤椅')
})

for (const [locale, expected] of [
  ['zh', '玩家 1 将一名工人从「谷物利用」召回家中'],
  ['en', 'Player 1 brings a person home from Grain Utilization'],
] as const) {
  test(`Tea Time names the person’s owner and original space in ${locale}`, matrixVariant(locale === 'zh'), async ({ page, request }) => {
    const cardId = 'E003_TeaTime'
    const fresh: GameSyncPayload = await postJson(request, `${BACKEND_URL}/api/game/new-sandbox`, {
      seed: 3, playerCount: 2, customCardIds: [],
    })
    expect(fresh.ok).toBe(true)
    const state = fresh.state
    state.round = 8
    state.currentPlayerIndex = 0
    const owner = state.players[0]!
    owner.minorHand = [cardId, 'C016_FieldFences']
    owner.resources.food = 2
    const grainSpace = state.actionSpaces.find(space => space.id === 'grain-utilization')!
    grainSpace.takenBy = [{ playerId: owner.id, workerId: owner.workers.find(worker => worker.isActive)!.id }]
    expect((await postJson(request, `${BACKEND_URL}/api/game/load`, { state })).ok).toBe(true)

    await page.addInitScript(lang => localStorage.setItem('open-agricola-locale-v2', lang), locale)
    await page.goto('/?page=game&player=p1&embedded=1&devMode=1')
    await page.locator('[data-action-id="meeting-place"] button').first().click()
    await page.locator('.interaction-actions [data-choice-value]:not([data-choice-value="__skip__"])').click()
    await page.locator(`[data-choice-value="${cardId}"]`).click()
    const row = page.locator('.action-log__text').filter({ hasText: expected })
    await expect(row).toHaveCount(1)
    await page.reload()
    await expect(row).toHaveCount(1)
  })
}
