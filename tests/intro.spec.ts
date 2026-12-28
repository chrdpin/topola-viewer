import {expect, test} from '@playwright/test';
import {setupHermeticEnvironment} from './helpers';

test.describe('Intro page', () => {
  test.beforeEach(async ({page, context}) => {
    await setupHermeticEnvironment(context);
    await page.goto('/');
  });

  test('displays the app name and the tree library', async ({page}) => {
    await expect(
      page.getByRole('heading', {name: 'Arbre familial'}),
    ).toBeVisible();
    await expect(page.getByTestId('tree-library')).toBeVisible();
    await expect(
      page.getByText('No saved tree yet.', {exact: false}),
    ).toBeVisible();
  });

  test('displays menu', async ({page}) => {
    await expect(page.getByText('Open file', {exact: true})).toBeVisible();
    // Files are never sent through a server.
    await expect(page.getByText('Load from URL', {exact: true})).toHaveCount(0);
  });

  test('changes and remembers the look', async ({page}) => {
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-style', 'moderne');
    await expect(html).toHaveAttribute('data-mantine-color-scheme', 'light');

    await page.getByRole('button', {name: 'Appearance'}).click();
    await page.getByRole('menuitem', {name: 'Warm'}).click();
    await expect(html).toHaveAttribute('data-style', 'chaleureux');

    await page.getByRole('button', {name: 'Appearance'}).click();
    await page.getByRole('menuitem', {name: 'Dark'}).click();
    await expect(html).toHaveAttribute('data-mantine-color-scheme', 'dark');

    await page.reload();
    await expect(html).toHaveAttribute('data-style', 'chaleureux');
    await expect(html).toHaveAttribute('data-mantine-color-scheme', 'dark');
  });
});
