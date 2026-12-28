import {expect, Page, test} from '@playwright/test';
import {mockGedcomResponse, setupHermeticEnvironment} from './helpers';

// A son whose birth comes from an unreliable source (QUAY 1), and a father
// married twice.
const GEDCOM = `0 HEAD
1 GEDC
2 VERS 5.5.1
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Son /Test/
1 SEX M
1 BIRT
2 DATE 1900
2 SOUR @S1@
3 QUAY 1
1 FAMC @F1@
0 @I2@ INDI
1 NAME Father /Test/
1 SEX M
1 FAMS @F1@
1 FAMS @F2@
0 @I3@ INDI
1 NAME Mother /First/
1 SEX F
1 FAMS @F1@
0 @I4@ INDI
1 NAME Wife /Second/
1 SEX F
1 FAMS @F2@
0 @F1@ FAM
1 HUSB @I2@
1 WIFE @I3@
1 CHIL @I1@
0 @F2@ FAM
1 HUSB @I2@
1 WIFE @I4@
0 @S1@ SOUR
1 TITL Family tale
0 TRLR
`;

/** Number of boxes and lines drawn with dashes, by kind. */
function dashed(page: Page, selector: string) {
  return page
    .getByTestId('content')
    .locator(selector)
    .evaluateAll(
      (elements) =>
        elements.filter((e) => getComputedStyle(e).strokeDasharray !== 'none')
          .length,
    );
}

test.describe('Dashes of uncertain data', () => {
  test.beforeEach(async ({context}) => {
    await setupHermeticEnvironment(context);
    await mockGedcomResponse(context, GEDCOM);
  });

  for (const view of ['hourglass', 'relatives', 'full']) {
    test(`can be hidden and shown again (${view})`, async ({page}) => {
      await page.goto(
        `/#/view?url=https://example.org/family.ged&indi=I1&view=${view}`,
      );
      await expect(page.getByTestId('content')).toContainText('Father');
      await expect.poll(() => dashed(page, '.frame')).toBeGreaterThan(0);
      const remarriages = () => dashed(page, '.additional-marriage');
      const remarriagesBefore = await remarriages();

      await page.getByText('Settings', {exact: true}).click();
      const setting = page
        .locator('form.details .item')
        .filter({hasText: 'Uncertain data'});
      await setting.getByText('like the rest', {exact: true}).click();
      await expect(page).toHaveURL(/[?&]q=h(&|$)/);
      await expect.poll(() => dashed(page, '.frame')).toBe(0);
      await expect
        .poll(() => dashed(page, '.link:not(.additional-marriage)'))
        .toBe(0);
      // The dashes of a second marriage mean something else: they stay.
      expect(await remarriages()).toBe(remarriagesBefore);
      if (view === 'full') {
        expect(remarriagesBefore).toBeGreaterThan(0);
      }

      await setting.getByText('with dashed lines', {exact: true}).click();
      await expect(page).not.toHaveURL(/[?&]q=/);
      await expect.poll(() => dashed(page, '.frame')).toBeGreaterThan(0);
    });
  }
});
