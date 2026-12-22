import {expect, test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {setupHermeticEnvironment} from './helpers';

test.describe('Receiving a tree from another app', () => {
  test.beforeEach(async ({context}) => {
    await setupHermeticEnvironment(context);
  });

  test('opens and saves the files left by the share menu', async ({page}) => {
    await page.goto('/');
    // What the service worker stores when Android shares a file to the app.
    const gedcom = readFileSync('src/datasource/testdata/test.ged', 'utf-8');
    await page.evaluate(async (text) => {
      const cache = await caches.open('arbre-reception');
      await cache.put(
        new URL('reception/0', location.href).href,
        new Response(new Blob([text]), {
          headers: {'X-File-Name': encodeURIComponent('famille reçue.ged')},
        }),
      );
    }, gedcom);

    await page.goto('/#/recevoir');
    await expect(page).toHaveURL(/\/view.*file=arbre-/);
    await expect(page.locator('#content')).toContainText('Bonifacy');

    // Saved in "My trees", and the received files are gone.
    await page.goto('/');
    await expect(page.getByTestId('tree-library')).toContainText(
      'famille reçue',
    );
    expect(
      await page.evaluate(
        async () =>
          (await (await caches.open('arbre-reception')).keys()).length,
      ),
    ).toBe(0);
  });

  test('goes home when nothing was received', async ({page}) => {
    await page.goto('/#/recevoir');
    await expect(page.getByTestId('tree-library')).toBeVisible();
  });
});
