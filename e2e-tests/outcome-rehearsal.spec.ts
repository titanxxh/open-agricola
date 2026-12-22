// @covers client/app/use-outcome-rehearsal.ts
// @covers client/app/GameContainerApi.tsx
// @covers client/services/gameTransport.ts
// @covers server/connection/room-router.ts
import { expect, test, type Page } from '@playwright/test'
import type { ActionChoiceOption } from '../shared/contract/types'
import { serializeSessionSnapshot } from '../shared/session/serialization'
import { createPaperKnifeSelection, paperKnifeCandidates } from '../server/__tests__/_helpers/outcome-rehearsal-fixture'
import { joinRoomClients, roomDriver, roomSnapshot } from './room-command-driver'

async function chooseInRehearsal(actor: Page, match: (option: ActionChoiceOption) => boolean) {
  const options = await actor.evaluate(() => {
    const event = window.lifecycleMessages.findLast(message => message.type === 'outcomeRehearsalUpdate')
    if (event?.type !== 'outcomeRehearsalUpdate' || event.update.status !== 'active') return []
    const interaction = event.update.response.interaction
    return interaction.stateId === 'wait' && interaction.request.kind === 'choice' ? interaction.request.options : []
  })
  const choice = options.find(match)
  if (!choice) throw new Error('Missing expected rehearsal choice')
  await actor.locator(`.interaction-bar [data-choice-value="${choice.value}"]`).click()
}

for (const outcome of ['complete', 'fail'] as const) {
  test(`A003_PaperKnife privately rehearses three outcomes: ${outcome}`, async ({ browser, request }) => {
    const pages: [Page, Page] = [await browser.newPage(), await browser.newPage()]
    const [actor, peer] = pages
    const candidates = outcome === 'complete' ? ['D162_ClayFirer', 'D122_ClayCarrier', 'C121_ClayKneader'] : paperKnifeCandidates
    const extra = 'C121_ClayKneader'
    const session = createPaperKnifeSelection(4233, outcome === 'fail' ? [...candidates, extra] : candidates)
    try {
      await joinRoomClients(pages, request)
      const driver = roomDriver(pages)
      await driver.command(0, { type: 'loadGame', state: serializeSessionSnapshot(session.state, session) })
      const hand = actor.locator('[data-interaction-focus="occupation-hand"][data-focus-player="p1"]')
      const bar = actor.locator('.interaction-bar')
      const confirm = bar.getByTestId('occupation-hand-confirm')
      const log = actor.locator('.action-log')
      const peerLog = peer.locator('.action-log')
      const privateTitle = 'Rehearsal log (only you)'
      const entry = bar.getByRole('button', { name: 'Rehearse all outcomes' })
      const cards = candidates.map(id => hand.locator(`[data-card-anchor="${id}"]`))
      const names = await Promise.all(cards.map(card => card.locator('.card-title').innerText()))
      if (outcome === 'fail') {
        await expect(confirm).toBeDisabled()
        await expect(bar.getByRole('button', { name: 'Confirm', exact: true })).toHaveCount(0)
        await expect(entry).toHaveCount(0)
        for (const card of cards) await card.click()
        await confirm.click()
      }
      await expect(bar.getByRole('status')).toContainText('You must complete Renovate House.')
      await expect(confirm).toHaveCount(0)
      await entry.click()
      await expect(log.getByRole('heading', { name: privateTitle })).toBeVisible()
      await expect(log.locator('.action-log__entry')).toHaveCount(0)
      const rejected = await roomSnapshot(actor)
      const peerState = await roomSnapshot(peer)
      for (const [index, name] of names.entries()) {
        await expect(bar.getByTestId('outcome-rehearsal-progress')).toContainText(`${index + 1}/3: Suppose you draw ${name}`)
        await expect(actor.getByRole('button', { name: 'Abandon rehearsal' })).toBeVisible()
        await expect(peer.locator('.header-compact .waiting-turn')).toBeVisible()
        await expect(peer.getByText(/Suppose you draw|Rehearse all outcomes|Abandon rehearsal/)).toHaveCount(0)
        expect(await roomSnapshot(peer)).toEqual(peerState)
        const next = bar.getByRole('button', { name: 'Start next rehearsal' })
        await expect(next).toHaveCount(0)
        await chooseInRehearsal(actor, option => option.sourceCard === 'A003_PaperKnife' && option.value !== '__skip__')
        const groups = log.locator('.action-log__round-group')
        await expect(groups).toHaveCount(index + 1)
        for (const [groupIndex, previousName] of names.slice(0, index + 1).reverse().entries()) {
          const group = groups.nth(groupIndex)
          await expect(group.locator('.action-log__round-header')).toContainText(previousName)
          await expect(group.locator('.action-log__entry').filter({ hasText: previousName }).first()).toBeVisible()
        }
        await expect(peerLog.getByRole('heading', { name: privateTitle })).toHaveCount(0)
        if (index < names.length - 1 || outcome === 'complete') {
          const progress = bar.getByTestId('outcome-rehearsal-progress')
          await expect(progress).toContainText(`${index + 1}/3: Suppose you draw ${name}`)
          await expect(progress).toContainText('The requirements for Renovate House are met.')
          await expect(bar.locator('[data-choice-value]')).toHaveCount(0)
          expect(await roomSnapshot(peer)).toEqual(peerState)
          if (index < names.length - 1) await next.click()
          else await bar.getByRole('button', { name: 'Finish rehearsal and draw' }).click()
        }
      }

      if (outcome === 'complete') {
        for (const page of pages) await expect.poll(async () => (await roomSnapshot(page)).state.players[0]!.houseType).toBe('clay')
        const events = (await roomSnapshot(actor)).state.events.slice(session.state.events.length)
        expect(events.filter(event => event.type === 'card.played').map(event => event.cardId)).toEqual(['D162_ClayFirer'])
        expect(events.filter(event => event.type === 'farm.renovated')).toHaveLength(1)
      } else {
        await expect(actor.locator('.interaction-bar [data-choice-value]').first()).toBeVisible()
        await expect.poll(() => actor.evaluate(() => {
          const event = window.lifecycleMessages.findLast(message => message.type === 'outcomeRehearsalUpdate')
          if (event?.type !== 'outcomeRehearsalUpdate' || event.update.status !== 'active') return false
          const interaction = event.update.response.interaction
          return interaction.stateId === 'wait' && interaction.sourceCard === 'E105_Pioneer'
        })).toBe(true)
        await chooseInRehearsal(actor, option =>
          option.effectPreview?.kind === 'resourceExchange' && option.effectPreview.resourcesGained?.clay === 1)
        await expect(bar.getByRole('alert')).toContainText(`With ${names[2]}, the rehearsal could not complete Renovate House. You are back at your previous choice.`)
        await expect(entry).toBeVisible()
        await expect(hand).toBeVisible()
        expect((await roomSnapshot(actor)).interaction).toEqual(rejected.interaction)
        expect((await roomSnapshot(peer)).state.players[0]!.houseType).toBe('wood')
        const replaced = hand.locator(`[data-card-anchor="${candidates[0]}"]`)
        const replacement = hand.locator(`[data-card-anchor="${extra}"]`)
        await replaced.click()
        await replacement.click()
        await expect(entry).toHaveCount(0)
        await expect(confirm).toBeEnabled()
        await confirm.click()
        await expect(entry).toBeEnabled()
        await replacement.click()
        await replaced.click()
        await expect(entry).toHaveCount(0)
        await expect(confirm).toBeDisabled()
      }
      await expect(log.getByRole('heading', { name: privateTitle })).toHaveCount(0)
      await expect(log.getByRole('heading', { name: 'Action Log', exact: true })).toBeVisible()
      await expect(actor.getByRole('button', { name: 'Abandon rehearsal' })).toHaveCount(0)
      expect(await peer.evaluate(() => window.lifecycleMessages.some(message => message.type === 'outcomeRehearsalUpdate'))).toBe(false)
    } finally {
      session.dispose()
      await Promise.all(pages.map(page => page.close()))
    }
  })
}
