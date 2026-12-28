import {expect, Page, test} from '@playwright/test';
import {setupGedcomRoute} from './helpers';

const PORTRAIT = {width: 430, height: 740};
const LANDSCAPE = {width: 814, height: 380};

/** Position of an element, checked to be visible. */
async function box(page: Page, selector: string) {
  const result = await page.locator(selector).boundingBox();
  expect(result).not.toBeNull();
  return result as NonNullable<typeof result>;
}

/** Distance between the start person and the middle of the chart area. */
async function offCenter(page: Page, area: string) {
  const chart = await box(page, area);
  const person = await page
    .locator(area)
    .getByText('Bonifacy')
    .first()
    .boundingBox();
  if (!person) {
    return Infinity;
  }
  return Math.hypot(
    person.x + person.width / 2 - (chart.x + chart.width / 2),
    person.y + person.height / 2 - (chart.y + chart.height / 2),
  );
}

test.describe('Phone held sideways', () => {
  test.beforeEach(async ({context, page}) => {
    await setupGedcomRoute(context);
    await page.setViewportSize(PORTRAIT);
  });

  test('puts the side panel on the right', async ({page}) => {
    await page.goto('/#/view?url=https://example.org/family.ged&indi=I1');
    await expect(page.getByTestId('chart')).toContainText('Bonifacy');
    // Upright: a bar at the bottom.
    expect((await box(page, '#sidebar')).width).toBe(PORTRAIT.width);

    await page.setViewportSize(LANDSCAPE);
    const bar = await box(page, '#sidebar');
    expect(bar.x + bar.width).toBe(LANDSCAPE.width);
    expect(bar.width).toBeLessThan(60);
    // The chart has all the height below the top bar.
    const chart = await box(page, '#svgContainer');
    expect(chart.height).toBeGreaterThan(LANDSCAPE.height - 60);

    await page.getByRole('button', {name: 'Expand sidebar'}).click();
    const panel = await box(page, '#sidebar');
    expect(panel.x + panel.width).toBe(LANDSCAPE.width);
    expect(panel.width).toBeLessThan(LANDSCAPE.width / 2);
    expect(panel.height).toBe(chart.height);
  });

  for (const [view, area] of [
    ['hourglass', '#svgContainer'],
    ['full', '.full-tree-svg'],
  ]) {
    test(`keeps the middle of the chart when turned (${view})`, async ({
      page,
    }) => {
      await page.goto(
        `/#/view?url=https://example.org/family.ged&indi=I1&view=${view}`,
      );
      await expect(page.getByTestId('content')).toContainText('Bonifacy');
      await expect.poll(() => offCenter(page, area)).toBeLessThan(120);
      const before = await offCenter(page, area);

      await page.setViewportSize(LANDSCAPE);
      await expect
        .poll(async () => Math.abs((await offCenter(page, area)) - before))
        .toBeLessThan(5);
      await page.getByRole('button', {name: 'Expand sidebar'}).click();
      await expect
        .poll(async () => Math.abs((await offCenter(page, area)) - before))
        .toBeLessThan(5);
      await page.setViewportSize(PORTRAIT);
      await expect
        .poll(async () => Math.abs((await offCenter(page, area)) - before))
        .toBeLessThan(5);
    });
  }
});
