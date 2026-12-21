import {readFileSync} from 'fs';
import {join} from 'path';
import {describe, expect, it} from 'vitest';
import {convertGedcom} from '../util/gedcom_util';
import {
  PERSON_HEIGHT,
  buildElkGraph,
  computeFullTreeLayout,
} from './full_tree_layout';

async function loadTestData() {
  const gedcom = readFileSync(
    join(__dirname, '../datasource/testdata/test.ged'),
    'utf-8',
  );
  return (await convertGedcom(gedcom, new Map())).chartData;
}

describe('full tree layout', () => {
  it('creates one node per person and per family', async () => {
    const data = await loadTestData();
    const graph = buildElkGraph(data);
    expect(graph.children).toHaveLength(data.indis.length + data.fams.length);
  });

  it('places every person, children below their parents', async () => {
    const data = await loadTestData();
    const layout = await computeFullTreeLayout(data);
    expect(layout.persons).toHaveLength(data.indis.length);

    const y = new Map(layout.persons.map((p) => [p.id, p.y]));
    for (const fam of data.fams) {
      for (const parent of [fam.husb, fam.wife]) {
        for (const child of fam.children || []) {
          const parentY = parent && y.get(parent);
          const childY = y.get(child);
          if (parentY !== undefined && parentY !== '' && childY !== undefined) {
            expect(childY).toBeGreaterThanOrEqual(parentY + PERSON_HEIGHT);
          }
        }
      }
    }
    expect(layout.edges.every((e) => e.points.length >= 2)).toBe(true);
  });
});
