import {expect, test} from '@playwright/test';
import {setupHermeticEnvironment} from './helpers';

test.describe('Photos added in the app', () => {
  test.beforeEach(async ({page, context}) => {
    await setupHermeticEnvironment(context);
    await page.goto('/');
  });

  test('adds a photo to a person, keeps it and removes it', async ({page}) => {
    await page.setInputFiles('#fileInput', 'src/datasource/testdata/test.ged');
    await expect(page.locator('#content')).toContainText('Bonifacy');
    const fileBefore = new URL(page.url().replace('#/', '')).searchParams.get(
      'file',
    );

    await page
      .getByTestId('person-media-input')
      .setInputFiles('src/datasource/testdata/topola.jpg');

    // The tree is opened again with the photo, under a new address.
    await expect
      .poll(() =>
        new URL(page.url().replace('#/', '')).searchParams.get('file'),
      )
      .not.toBe(fileBefore);
    const media = page.getByTestId('person-media');
    await expect(media).toContainText('topola');
    await expect(page.locator('.person-image img')).toHaveCount(1);
    await expect(page.locator('#chart image')).not.toHaveCount(0);

    // Still there after reopening the app.
    await page.reload();
    await expect(page.getByTestId('person-media')).toContainText('topola');

    await page
      .getByTestId('person-media')
      .getByRole('button', {name: 'Remove'})
      .click();
    await page
      .getByRole('dialog')
      .getByRole('button', {name: 'Remove'})
      .click();
    await expect(page.getByTestId('person-media')).not.toContainText('topola');
    await expect(page.locator('#chart image')).toHaveCount(0);
  });
});
