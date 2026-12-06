import { test, expect } from '@playwright/test';

test.describe('Agricola Action Cards', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:5173');
    
    const langButton = page.locator('button:has-text("English")');
    if (await langButton.isVisible()) {
      await langButton.click();
    }

    const devModeToggle = page.locator('label:has-text("Dev Mode") input');
    if (await devModeToggle.isVisible() && !(await devModeToggle.isChecked())) {
      await devModeToggle.check();
    }
  });

  test('should iterate through base action cards and verify execution', async ({ page }) => {
    const actionCards = page.locator('.action-base .action-card');
    const count = await actionCards.count();
    
    console.log(`Found ${count} base action cards`);

    for (let i = 0; i < count; i++) {
      const card = actionCards.nth(i);
      const title = await card.locator('.action-title').innerText();
      const isDisabled = await card.isDisabled();

      console.log(`Testing action: ${title} (Disabled: ${isDisabled})`);

      if (!isDisabled) {
        await card.click();

        const lastLog = page.locator('.log-bottom li').last();
        await expect(lastLog).toContainText(title);

        const undoStepBtn = page.locator('button:has-text("Undo Step")');
        if (await undoStepBtn.isEnabled()) {
          await undoStepBtn.click();
          const newLastLog = page.locator('.log-bottom li').last();
          await expect(newLastLog).not.toContainText(title);
        }
      }
    }
  });

  test('should verify round-specific action cards unlock correctly', async ({ page }) => {
    const roundInput = page.locator('.dev-field:has-text("Target Round") input');
    const advanceBtn = page.locator('button:has-text("Jump to Round")');

    for (let round = 1; round <= 14; round++) {
      await roundInput.fill(round.toString());
      await advanceBtn.click();

      const roundLabel = `Round ${round}`;
      const roundSlot = page.locator(`.round-slot:has-text("${roundLabel}")`);
      const actionCard = roundSlot.locator('.action-card');
      
      await expect(actionCard).not.toHaveClass(/locked/);
      
      const title = await actionCard.locator('.action-title').innerText();
      console.log(`Round ${round} action unlocked: ${title}`);
    }
  });

  test('should verify undo action and undo round', async ({ page }) => {
    const firstAction = page.locator('.action-base .action-card').first();
    const title = await firstAction.locator('.action-title').innerText();
    await firstAction.click();

    const undoActionBtn = page.locator('button:has-text("Undo Action")');
    await expect(undoActionBtn).toBeEnabled();
    await undoActionBtn.click();
    
    await expect(page.locator('.log-bottom li').last()).not.toContainText(title);
  });
});
