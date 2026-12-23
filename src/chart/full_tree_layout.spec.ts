import {readFileSync} from 'fs';
import {join} from 'path';
import {CoreTheme, NodePlugin, createFixedTextMeasurer} from 'topola/core';
import {createDetailedNodePlugin} from 'topola/presets';
import {describe, expect, it} from 'vitest';
import {convertGedcom} from '../util/gedcom_util';
import {
  PERSON_HEIGHT,
  buildElkGraph,
  computeFullTreeLayout,
} from './full_tree_layout';
import {
  TOPOLA_CORE_THEME,
  buildCoupleGraph,
  computeTopolaFullTreeLayout,
} from './full_tree_topola';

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

describe('full tree with Topola boxes', () => {
  it('draws each person once and places every couple', async () => {
    const data = await loadTestData();
    const graph = buildCoupleGraph(data);
    const drawn = graph.nodes.flatMap((n) =>
      [n.indiId, n.spouseId].filter(Boolean),
    );
    expect(new Set(drawn).size).toBe(data.indis.length);
    expect(drawn).toHaveLength(data.indis.length);

    const plugin = createDetailedNodePlugin({
      model: data,
    }) as unknown as NodePlugin<CoreTheme>;
    const layout = await computeTopolaFullTreeLayout(
      data,
      plugin,
      {...TOPOLA_CORE_THEME, ...plugin.defaultTheme} as CoreTheme,
      createFixedTextMeasurer(),
    );
    expect(layout.nodes).toHaveLength(graph.nodes.length);
    expect(layout.links.every((l) => l.points.length >= 2)).toBe(true);
  });
});

describe('remarriages in the full tree', () => {
  it('draws the marriages of one person side by side', async () => {
    const data = {
      indis: [
        {id: 'P', firstName: 'Pierre', sex: 'M', fams: ['F1', 'F2', 'F3']},
        {id: 'A', firstName: 'Anne', sex: 'F', fams: ['F1']},
        {id: 'B', firstName: 'Berthe', sex: 'F', fams: ['F2']},
        {id: 'C', firstName: 'Claire', sex: 'F', fams: ['F3']},
        {id: 'K1', firstName: 'Kid1', famc: 'F1'},
        {id: 'K2', firstName: 'Kid2', famc: 'F2'},
        {id: 'K3', firstName: 'Kid3', famc: 'F3'},
      ],
      fams: [
        {id: 'F1', husb: 'P', wife: 'A', children: ['K1']},
        {id: 'F2', husb: 'P', wife: 'B', children: ['K2']},
        {id: 'F3', husb: 'P', wife: 'C', children: ['K3']},
      ],
    };
    const graph = buildCoupleGraph(data);
    expect(graph.groups.filter((g) => g.length > 1)).toEqual([
      ['fam:F1', 'fam:F2', 'fam:F3'],
    ]);
    // Pierre is on the right of his first couple, next to his other wives.
    expect(graph.home.get('P')).toEqual({
      nodeId: 'fam:F1',
      slot: 'spouseParents',
    });

    const plugin = createDetailedNodePlugin({
      model: data,
    }) as unknown as NodePlugin<CoreTheme>;
    const layout = await computeTopolaFullTreeLayout(
      data,
      plugin,
      {...TOPOLA_CORE_THEME, ...plugin.defaultTheme} as CoreTheme,
      createFixedTextMeasurer(),
    );
    const dashed = layout.links.filter((l) => l.kind === 'additionalMarriage');
    expect(dashed).toHaveLength(2);
    for (const link of dashed) {
      // Short horizontal lines between neighbouring couples.
      expect(link.points).toHaveLength(2);
      expect(link.points[0].y).toBe(link.points[1].y);
      expect(link.points[1].x - link.points[0].x).toBeLessThan(100);
    }
  });
});

describe('dashed line of a remarriage', () => {
  it('ends on the box of the other spouse, not on a wide marriage box', async () => {
    const data = {
      indis: [
        {id: 'P', firstName: 'Pierre', sex: 'M', fams: ['F1', 'F2']},
        {id: 'A', firstName: 'Anne', sex: 'F', fams: ['F1']},
        {id: 'B', firstName: 'Lou', sex: 'F', fams: ['F2']},
      ],
      fams: [
        {id: 'F1', husb: 'P', wife: 'A'},
        {
          id: 'F2',
          husb: 'P',
          wife: 'B',
          // A long place makes the marriage box wider than Lou's box.
          marriage: {
            date: {year: 1773},
            place: 'Saint-Brieuc, 22278, Côtes-d’Armor, Bretagne, France',
          },
        },
      ],
    };
    const plugin = createDetailedNodePlugin({
      model: data,
    }) as unknown as NodePlugin<CoreTheme>;
    const layout = await computeTopolaFullTreeLayout(
      data,
      plugin,
      {...TOPOLA_CORE_THEME, ...plugin.defaultTheme} as CoreTheme,
      createFixedTextMeasurer(),
    );
    const [dashed] = layout.links.filter(
      (l) => l.kind === 'additionalMarriage',
    );
    const box = (indiId: string) => {
      for (const n of layout.nodes) {
        const r = n.regions.find((r) => r.kind === 'person' && r.id === indiId);
        if (r) {
          return {left: n.x + r.x, right: n.x + r.x + r.width};
        }
      }
      throw new Error(indiId);
    };
    expect(dashed.points[0].x).toBeCloseTo(box('P').right);
    expect(dashed.points[1].x).toBeCloseTo(box('B').left);
  });
});

describe('families with a missing spouse in the full tree', () => {
  it('starts the links of the children from a box', async () => {
    const data = {
      indis: [
        {id: 'P', firstName: 'Paul', sex: 'M', fams: ['F1', 'F2']},
        {id: 'J', firstName: 'Jeanne', sex: 'F', fams: ['F1']},
        {id: 'K1', firstName: 'Louis', famc: 'F1'},
        {id: 'K2', firstName: 'Pierre', famc: 'F2'},
        {id: 'M', firstName: 'Marie', sex: 'F', fams: ['F3']},
        {id: 'K3', firstName: 'Rose', famc: 'F3'},
      ],
      fams: [
        {id: 'F1', husb: 'P', wife: 'J', children: ['K1']},
        // Second family of Paul, mother unknown.
        {id: 'F2', husb: 'P', children: ['K2']},
        // Mother alone.
        {id: 'F3', wife: 'M', children: ['K3']},
      ],
    };
    const graph = buildCoupleGraph(data);
    // Paul is drawn again for his second family, as in the hourglass chart.
    expect(graph.nodes.find((n) => n.id === 'fam:F2')?.indiId).toBe('P');

    const plugin = createDetailedNodePlugin({
      model: data,
    }) as unknown as NodePlugin<CoreTheme>;
    const layout = await computeTopolaFullTreeLayout(
      data,
      plugin,
      {...TOPOLA_CORE_THEME, ...plugin.defaultTheme} as CoreTheme,
      createFixedTextMeasurer(),
    );
    for (const [famNode, child] of [
      ['fam:F2', 'K2'],
      ['fam:F3', 'K3'],
    ]) {
      const node = layout.nodes.find((n) => n.id === famNode);
      const link = layout.links.find((l) => l.childIndiId === child);
      expect(node && link).toBeTruthy();
      if (!node || !link) {
        continue;
      }
      // The link starts at the bottom of the parent's box (no marriage box).
      const start = link.points[0];
      const left = node.x + node.bounds.x;
      expect(start.x).toBeGreaterThanOrEqual(left);
      expect(start.x).toBeLessThanOrEqual(left + node.bounds.width);
      expect(
        Math.abs(start.y - (node.y + node.bounds.y + node.bounds.height)),
      ).toBeLessThan(2);
    }
  });
});

describe('aligned generations in the full tree', () => {
  it('puts each generation in one row, the middles of the boxes on one line', async () => {
    const data = {
      indis: [
        {id: 'G', firstName: 'Gaston', sex: 'M', fams: ['F1']},
        {id: 'H', firstName: 'Hélène', sex: 'F', fams: ['F1']},
        // A long box (dates and places) next to a short one, same generation.
        {
          id: 'P',
          firstName: 'Paul',
          sex: 'M',
          famc: 'F1',
          fams: ['F2'],
          birth: {date: {year: 1900}, place: 'Lyon'},
          death: {date: {year: 1980}, place: 'Paris'},
        },
        {id: 'U', firstName: 'Ugo', sex: 'M', famc: 'F1'},
        {id: 'M', firstName: 'Marie', sex: 'F', fams: ['F2']},
        {id: 'K', firstName: 'Kid', famc: 'F2'},
      ],
      fams: [
        {id: 'F1', husb: 'G', wife: 'H', children: ['P', 'U']},
        {id: 'F2', husb: 'P', wife: 'M', children: ['K']},
      ],
    };
    const plugin = createDetailedNodePlugin({
      model: data,
    }) as unknown as NodePlugin<CoreTheme>;
    const layout = await computeTopolaFullTreeLayout(
      data,
      plugin,
      {...TOPOLA_CORE_THEME, ...plugin.defaultTheme} as CoreTheme,
      createFixedTextMeasurer(),
      {alignGenerations: true},
    );
    expect(layout.rows?.map((r) => r.generation)).toEqual([0, 1, 2]);
    const middle = (indiId: string) => {
      for (const n of layout.nodes) {
        const r = n.regions.find((r) => r.kind === 'person' && r.id === indiId);
        if (r) {
          return n.y + r.y + r.height / 2;
        }
      }
      throw new Error(indiId);
    };
    expect(middle('U')).toBeCloseTo(middle('P'));
    expect(middle('G')).toBeLessThan(middle('P'));
    expect(middle('K')).toBeGreaterThan(middle('P'));
    // The rows do not overlap.
    const rows = layout.rows ?? [];
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].top).toBeGreaterThan(rows[i - 1].bottom);
    }
  });
});
