import {describe, expect, it} from 'vitest';
import {explicitFamilyContent, explicitPersonContent} from './explicit_content';

type PersonCtx = Parameters<typeof explicitPersonContent>[0];
type FamilyCtx = Parameters<typeof explicitFamilyContent>[0];

function person(record: Record<string, unknown>): PersonCtx {
  return {personId: 'I1', person: {id: 'I1', ...record}} as PersonCtx;
}

function texts(content: {symbolLines?: Array<{text: string}>}) {
  return (content.symbolLines ?? []).map((line) => line.text);
}

describe('explicitPersonContent', () => {
  it('writes births and deaths in French words', () => {
    const content = explicitPersonContent(
      person({
        sex: 'F',
        birth: {date: {day: 8, month: 1, year: 1940}, place: 'Lyon'},
        death: {date: {year: 2016}},
      }),
      {locale: 'fr'},
    );
    expect(texts(content)).toEqual([
      'Née le 8 janv. 1940',
      'à Lyon',
      'Décédée en 2016',
    ]);
    expect(content.symbolLines.every((line) => line.symbol === '')).toBe(true);
  });

  it('keeps the qualifier of approximate dates', () => {
    const content = explicitPersonContent(
      person({
        sex: 'M',
        birth: {date: {year: 1648, qualifier: 'abt'}},
        death: {
          date: {year: 1689, qualifier: 'before'},
          place: 'Menetou-Salon',
        },
      }),
      {locale: 'fr'},
    );
    const [birth, death, place] = texts(content);
    expect(birth).toMatch(/^Né vers 1648$/);
    expect(death).toMatch(/^Décédé avant 1689$/);
    expect(place).toBe('à Menetou-Salon');
  });

  it('writes a range of years with "entre"', () => {
    const content = explicitPersonContent(
      person({
        sex: 'F',
        birth: {dateRange: {from: {year: 1782}, to: {year: 1783}}},
      }),
      {locale: 'fr'},
    );
    expect(texts(content)).toEqual(['Née entre 1782 et 1783']);
  });

  it('writes a place without date and a death without details', () => {
    const content = explicitPersonContent(
      person({birth: {place: 'Albi'}, death: {confirmed: true}}),
      {locale: 'fr'},
    );
    expect(texts(content)).toEqual(['Né(e) à Albi', 'Décédé(e)']);
  });

  it('writes English words for other languages', () => {
    const content = explicitPersonContent(
      person({birth: {date: {year: 1800}, place: 'Paris'}}),
      {locale: 'en'},
    );
    expect(texts(content)).toEqual(['Born 1800', 'in Paris']);
  });
});

describe('explicitFamilyContent', () => {
  it('writes the marriage in words', () => {
    const content = explicitFamilyContent(
      {
        family: {
          id: 'F1',
          marriage: {date: {day: 20, month: 1, year: 1648}, place: 'Bourges'},
        },
      } as FamilyCtx,
      {locale: 'fr'},
    );
    expect(texts(content)).toEqual(['Mariés le 20 janv. 1648', 'à Bourges']);
  });
});
