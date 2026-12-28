import {expect, Page, test} from '@playwright/test';
import {mockGedcomResponse, setupHermeticEnvironment} from './helpers';

/** Families as [number, father, mother, children]. */
const FAMILIES: [number, string, string, string[]][] = [
  [0, 'Oldfather', 'Oldmother', ['Sister', 'Brother']],
  [1, 'Husband', 'Sister', ['Father']],
  [2, 'Brother', 'Wife', ['Mother']],
  [3, 'Father', 'Mother', ['Me']],
];

// The parents of "Me" are cousins.
const PEOPLE = [...new Set(FAMILIES.flatMap(([, f, m, c]) => [f, m, ...c]))];
const GEDCOM = [
  '0 HEAD',
  '1 GEDC',
  '2 VERS 5.5.1',
  '1 CHAR UTF-8',
  ...PEOPLE.flatMap((name) => [
    `0 @${name}@ INDI`,
    `1 NAME ${name} /Test/`,
    ...FAMILIES.flatMap(([id, father, mother, children]) => [
      ...(father === name || mother === name ? [`1 FAMS @F${id}@`] : []),
      ...(children.includes(name) ? [`1 FAMC @F${id}@`] : []),
    ]),
  ]),
  ...FAMILIES.flatMap(([id, father, mother, children]) => [
    `0 @F${id}@ FAM`,
    `1 HUSB @${father}@`,
    `1 WIFE @${mother}@`,
    ...children.map((child) => `1 CHIL @${child}@`),
  ]),
  '0 TRLR',
].join('\n');

const URL = '/#/view?url=https://example.org/family.ged&indi=Me';

function boxes(page: Page, name: string) {
  return page.locator('#chart g.node').filter({hasText: name});
}

test.describe('Repeated branches', () => {
  test.beforeEach(async ({context}) => {
    await setupHermeticEnvironment(context);
    await mockGedcomResponse(context, GEDCOM);
  });

  test('are drawn once when asked for, with a sign', async ({page}) => {
    await page.goto(URL);
    await expect(boxes(page, 'Oldfather')).toHaveCount(2);
    const sign = page.locator('.repeated-branch');
    await expect(sign).toHaveCount(0);

    await page.getByText('Settings', {exact: true}).click();
    const setting = page
      .locator('form.details .item')
      .filter({hasText: 'Repeated branches'});
    await setting.getByText('shown once, with a link').click();
    await expect(boxes(page, 'Oldfather')).toHaveCount(1);
    await expect(sign).toHaveCount(1);
    await expect(page).toHaveURL(/[?&]rb=1(&|$)/);

    await setting.getByText('shown every time').click();
    await expect(boxes(page, 'Oldfather')).toHaveCount(2);
    await expect(sign).toHaveCount(0);
    await expect(page).not.toHaveURL(/[?&]rb=/);
  });

  test('the sign goes to the place of the branch', async ({page}) => {
    await page.setViewportSize({width: 430, height: 740});
    await page.goto(`${URL}&rb=1`);
    await page.locator('.repeated-branch').click();

    const target = boxes(page, 'Oldfather');
    await expect(target).toHaveClass(/branch-target/);
    await expect
      .poll(async () => {
        const chart = await page.locator('#svgContainer').boundingBox();
        const box = await target.boundingBox();
        return chart && box
          ? Math.hypot(
              box.x + box.width / 2 - chart.x - chart.width / 2,
              box.y + box.height / 2 - chart.y - chart.height / 2,
            )
          : Infinity;
      })
      .toBeLessThan(10);
  });

  test('can be opened by hand with [+]', async ({page}) => {
    await page.goto(`${URL}&rb=1`);
    await expect(boxes(page, 'Oldfather')).toHaveCount(1);
    await page.locator('g.expander[data-state="plus"]').click({force: true});
    await expect(boxes(page, 'Oldfather')).toHaveCount(2);
    await expect(page.locator('.repeated-branch')).toHaveCount(0);
  });

  test('opens the branch here when the other place is folded', async ({
    page,
  }) => {
    await page.goto(`${URL}&rb=1`);
    const kept = page.locator(
      'g.expander[data-node-id="F1"][data-slot="spouseParents"]',
    );
    await kept.click({force: true});
    await expect(boxes(page, 'Oldfather')).toHaveCount(0);
    await page.locator('.repeated-branch').click();
    await expect(boxes(page, 'Oldfather')).toHaveCount(1);
  });
});
