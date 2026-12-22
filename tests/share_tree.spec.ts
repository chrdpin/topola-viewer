import {expect, test} from '@playwright/test';
import {setupHermeticEnvironment} from './helpers';

test.describe('Sharing a tree', () => {
  test.beforeEach(async ({page, context}) => {
    await setupHermeticEnvironment(context);
    await page.goto('/');
  });

  test('shares a .gdz file that brings the photos along', async ({
    page,
    browser,
  }, testInfo) => {
    await page.setInputFiles('#fileInput', 'src/datasource/testdata/test.ged');
    await expect(page.locator('#content')).toContainText('Bonifacy');
    await page
      .getByTestId('person-media-input')
      .setInputFiles('src/datasource/testdata/topola.jpg');
    await expect(page.locator('#chart image')).not.toHaveCount(0);

    // Without a share menu (as in this browser), the file is downloaded.
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', {name: 'Share', exact: true}).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('test.gdz');
    const path = testInfo.outputPath('test.gdz');
    await download.saveAs(path);

    // Someone else opens it: the photo is there.
    const other = await browser.newContext();
    await setupHermeticEnvironment(other);
    const otherPage = await other.newPage();
    await otherPage.goto('/');
    await otherPage.setInputFiles('#fileInput', path);
    await expect(otherPage.locator('#content')).toContainText('Bonifacy');
    await expect(otherPage.locator('#chart image')).not.toHaveCount(0);
    await other.close();
  });
});
