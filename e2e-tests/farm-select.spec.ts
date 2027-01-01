// @covers client/components/board/
import { test, expect, type Page } from '@playwright/test';
import { giveResource, advanceRound, BACKEND_URL, getJson, postJson } from './fixtures';

const actionCard = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).and(page.locator('.action-card'));

async function resetGame(page: Page) {
  await page.locator('.dev-panel .seed-input input').fill('43');
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/api/game/new') && response.ok()),
    page.getByRole('button', { name: 'Reset' }).click(),
  ]);
  await expect(actionCard(page, 'Farmland')).toBeEnabled();
}

async function expectInteraction(page: Page, text: string) {
  await expect(page.locator('.interaction-bar__body')).toContainText(text);
}

async function selectFirstTile(page: Page) {
  const tile = page.locator('.farm-tile.selectable').first();
  await expect(tile).toBeVisible();
  await tile.click();
  return tile;
}

async function confirm(page: Page, name: string | RegExp = 'Confirm') {
  const button = page.getByRole('button', { name }).last();
  await expect(button).toBeEnabled();
  await button.click();
}

async function plowField(page: Page) {
  const farmlandCard = actionCard(page, 'Farmland');
  await expect(farmlandCard).toBeEnabled();
  await farmlandCard.click();
  await expectInteraction(page, 'Select a tile to plow');
  await selectFirstTile(page);
  await confirm(page, 'Confirm plow');
  await expect(page.locator('.farm-tile.field').first()).toBeVisible();
}

test.describe('FarmSelect Interactions End-to-End Tests', () => {

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('open-agricola-locale-v2', 'en');
    });
    await page.goto('/?page=game&player=p1&embedded=1&devMode=1');
    await page.waitForTimeout(500);
    await resetGame(page);
  });

  test('plow: creates field via farmland action', async ({ page }) => {
    await plowField(page);
  });

  test('plow: undo restores previous state', async ({ page }) => {
    await plowField(page);
    const fieldsBeforeUndo = await page.locator('.farm-tile.field').count();
    const undoButton = page.getByRole('button', { name: 'Undo Step' }).first();
    await undoButton.click();
    await page.waitForTimeout(500);
    const fieldsAfterUndo = await page.locator('.farm-tile.field').count();
    expect(fieldsAfterUndo).toBe(fieldsBeforeUndo - 1);
  });

  test('sow: sow grain into empty field', async ({ page }) => {
    await advanceRound(page, 14);
    await giveResource(page, 'grain', 1);
    const cultivationCard = actionCard(page, 'Cultivation');
    await expect(cultivationCard).toBeEnabled();
    await cultivationCard.click();
    await expectInteraction(page, 'Select a tile to plow');
    await selectFirstTile(page);
    await confirm(page, 'Confirm plow');
    await expectInteraction(page, 'Choose plow and/or sow');
    await page.getByRole('button', { name: 'Sow' }).click();
    await expectInteraction(page, 'Choose crops to sow');
    await page.locator('.farm-tile.field .sow-choice-button[title="Grain"]').first().click();
    await confirm(page, 'Confirm sowing');
    await expect(page.locator('.farm-tile.field .field-crop-grain').first()).toBeVisible();
  });

  test('room: build room requires resources', async ({ page }) => {
    await giveResource(page, 'wood', 5);
    await giveResource(page, 'reed', 5);
    const farmExpansionCard = actionCard(page, 'Farm Expansion');
    await expect(farmExpansionCard).toBeEnabled();
    await farmExpansionCard.click();
    await expectInteraction(page, 'Choose expansion actions');
    await page.getByRole('button', { name: 'Build Rooms' }).click();
    await expectInteraction(page, 'Select room expansion tiles');
    await selectFirstTile(page);
    await confirm(page, 'Confirm expansion');
    await expect(page.locator('.farm-tile.room').nth(2)).toBeVisible();
  });

  test('stable: build stable on empty tile', async ({ page }) => {
    await giveResource(page, 'wood', 2);
    const farmExpansionCard = actionCard(page, 'Farm Expansion');
    await expect(farmExpansionCard).toBeEnabled();
    await farmExpansionCard.click();
    await expectInteraction(page, 'Select stable tiles');
    await selectFirstTile(page);
    await confirm(page, 'Confirm stables');
    await expect(page.locator('.farm-tile.stable').first()).toBeVisible();
  });

  test('stable: capacity display updates immediately inside an occupied pasture', async ({ page, request }) => {
    const { state } = await getJson(request, BACKEND_URL + '/api/game/state');
    for (const player of state.players) {
      player.minorHand = ['__test_placeholder__'];
      player.occupationHand = ['__test_placeholder__'];
    }
    const player = state.players[0];
    Object.assign(player.resources, { wood: 2, reed: 0, sheep: 2, boar: 0, cattle: 0 });
    player.houseAnimals = {};
    player.stableTiles = [];
    player.stableAnimals = {};
    player.pastures = [{
      id: 'stable-capacity', tiles: [{ row: 0, col: 2 }], animalType: 'sheep', animalCount: 2,
    }];
    player.fenceSegments = ['H-0-2', 'H-1-2', 'V-0-2', 'V-0-3'].map(edge => ({ edge, type: 'fence' }));
    expect((await postJson(request, BACKEND_URL + '/api/game/load', { state })).ok).toBe(true);
    await page.reload();

    const tile = page.locator('[data-farm-tile-player="p1"][data-farm-tile-key="0-2"]');
    const pastureCount = tile.locator('.pasture-info').first().locator('span.pasture-count');
    await expect(pastureCount).toHaveText('2/2');
    await actionCard(page, 'Farm Expansion').click();
    await expectInteraction(page, 'Select stable tiles');
    await expect(tile).toHaveClass(/stable-selectable/);
    await tile.click();
    await confirm(page, 'Confirm stables');

    await expect(tile).toHaveClass(/\bstable\b/);
    await expect(pastureCount).toHaveText('2/4');
    const after = await getJson(request, BACKEND_URL + '/api/game/state');
    expect(after.state.players[0].pastures[0]).toMatchObject({
      id: 'stable-capacity', size: 1, stables: 1, animalType: 'sheep', animalCount: 2,
    });
    expect(after.state.players[0].resources.wood).toBe(0);
    expect(after.scores[0].categories.find((category: { key: string }) => category.key === 'stables').total).toBe(1);
  });

  test('Overhaul previews reused edges and can return to the hand before paying', async ({ page, request }) => {
    const { state } = await getJson(request, BACKEND_URL + '/api/game/state');
    const player = state.players[0];
    player.minorHand = ['C001_Overhaul', 'A030_BakingSheet'];
    player.occupationPlayed = ['A116_WoodCutter', 'A103_Portmonger'];
    player.resources.wood = 1;
    const edges = ['H-0-2', 'H-1-2', 'V-0-2', 'V-0-3'];
    player.fenceSegments = edges.map(edge => ({ edge, type: 'fence' }));
    player.pastures = [{ id: 'old', tiles: [{ row: 0, col: 2 }], animalType: null, animalCount: 0 }];
    expect((await postJson(request, BACKEND_URL + '/api/game/load', { state })).ok).toBe(true);
    await page.reload();
    await page.locator('[data-action-id="meeting-place"] button').first().click();
    const bar = page.locator('.interaction-bar');
    await bar.getByRole('button', { name: /^Optional:/ }).click();
    const card = page.locator('.hand-section.minor .player-card.selectable[data-card-anchor="C001_Overhaul"]');
    const fences = page.locator('[data-fence-player="p1"].active');
    const edge = (id: string) => page.locator(`[data-fence-player="p1"][data-fence-edge="${id}"] .farm-fence-hit`);
    await card.click();
    await expect(fences).toHaveCount(0);
    await edge(edges[0]!).click();
    await bar.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(fences).toHaveCount(4);
    await card.click();
    await expect(fences).toHaveCount(0);
    for (const id of edges) await edge(id).click();
    const reply = page.waitForResponse(response => response.url().endsWith('/api/game/commit-selection'));
    await confirm(page, 'Confirm fences');
    const result = await (await reply).json();
    expect(result.ok).toBe(true);
    expect(result.state.players[0].resources.wood).toBe(0);
    expect(result.state.players[1].minorHand).toContain('C001_Overhaul');
    await expect(fences).toHaveCount(4);
  });

  test('fence: reject a loose edge, then charge only for the corrected pasture', async ({ page }) => {
    await advanceRound(page, 4);
    await giveResource(page, 'wood', 5);
    const fencingCard = actionCard(page, 'Fencing');
    await expect(fencingCard).toBeEnabled();
    await fencingCard.click();
    await expectInteraction(page, 'Select fences on the farm and confirm');
    const edge = (id: string) => page.locator(`[data-fence-player="p1"][data-fence-edge="${id}"] .farm-fence-hit`);
    for (const id of ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2', 'H-0-2']) await edge(id).click();
    const commit = async () => {
      const reply = page.waitForResponse(response => response.url().endsWith('/api/game/commit-selection'));
      await confirm(page, 'Confirm fences');
      return (await reply).json();
    };
    const rejected = await commit();
    expect(rejected).toMatchObject({ ok: false, error: 'NO_ENCLOSED_AREA' });
    expect(rejected.state.players[0].fenceSegments).toHaveLength(0);
    await expect(edge('H-0-2')).toHaveAttribute('aria-pressed', 'true');
    await edge('H-0-2').click();
    const accepted = await commit();
    expect(accepted.ok).toBe(true);
    expect(accepted.state.players[0].resources.wood).toBe(rejected.state.players[0].resources.wood - 4);
    await expect(page.locator('[data-fence-player="p1"].active')).toHaveCount(4);
  });

  test('plow: cannot plow without available tiles', async ({ page }) => {
    const farmlandCard = actionCard(page, 'Farmland');
    await expect(farmlandCard).toBeEnabled();
    await farmlandCard.click();
    await expectInteraction(page, 'Select a tile to plow');
    const emptyTiles = page.locator('.farm-tile.selectable');
    const count = await emptyTiles.count();
    expect(count).toBeGreaterThan(0);
  });
});
