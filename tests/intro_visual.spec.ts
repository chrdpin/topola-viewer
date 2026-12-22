import {expect, test} from '@playwright/test';
import {setupHermeticEnvironment} from './helpers';

test.describe('Intro page visual validation @visual', () => {
  test.beforeEach(async ({page, context}) => {
    await setupHermeticEnvironment(context);
    await page.goto('/');
  });

  test('intro-page', async ({page}) => {
    await expect(page.getByTestId('tree-library')).toBeVisible();

    // Overwrite the dynamic build version right before the screenshot.
    await page.evaluate(() => {
      const versionEl = document.querySelector('.version');
      if (versionEl) {
        (versionEl as HTMLElement).innerText =
          'version: 2026-01-01 00:00 (testcommit)';
      }
    });

    await expect(page).toHaveScreenshot('intro-page.png');
  });
});
