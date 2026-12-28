import {
  computeLayout,
  createFixedTextMeasurer,
  ExpanderKey,
  FamilyGraph,
  LayoutResult,
} from 'topola/core';
import {createModelGraph, ModelData} from 'topola/model';
import {createDetailedNodePlugin} from 'topola/presets';
import {describe, expect, it} from 'vitest';
import {
  planRepeatedBranches,
  RepeatedBranchesOptions,
} from './repeated_branches';

/** Families as [id, father, mother, children]. */
type Fam = [string, string | undefined, string | undefined, string[]];

function model(fams: Fam[]): ModelData {
  const people = new Map<string, {famc?: string; fams: string[]}>();
  const person = (id: string) => {
    const found = people.get(id) ?? {fams: []};
    people.set(id, found);
    return found;
  };
  for (const [id, husb, wife, children] of fams) {
    [husb, wife].forEach((p) => p && person(p).fams.push(id));
    children.forEach((c) => (person(c).famc = id));
  }
  return {
    indis: [...people].map(([id, p]) => ({id, firstName: id, ...p})),
    fams: fams.map(([id, husb, wife, children]) => ({
      id,
      husb,
      wife,
      children,
    })),
  } as ModelData;
}

function layout(
  graph: FamilyGraph,
  options: Omit<RepeatedBranchesOptions, 'toggled'>,
  collapsed?: Set<ExpanderKey>,
): LayoutResult {
  return computeLayout({startIndi: options.startIndi, collapsed}, {
    graph,
    chart: options.relatives ? 'relatives' : 'hourglass',
    nodePlugin: createDetailedNodePlugin({model: graph as never} as never),
    measurer: createFixedTextMeasurer(),
    maxAncestorGenerations: options.maxUp,
    maxDescendantGenerations: options.maxDown,
  } as never);
}

/** Every [+]/[-] of a layout, with its state. */
function buttons(result: LayoutResult) {
  return new Map(
    result.nodes.flatMap((n) =>
      Object.entries(n.expanders).map(([slot, state]) => [
        `${n.id}:${slot}`,
        state,
      ]),
    ),
  );
}

// The parents of ME are second cousins: their grandmothers A2 and B2 are
// sisters, children of F0.
const COUSINS: Fam[] = [
  ['F00', 'GG1', 'GG2', ['G1']],
  ['F0', 'G1', 'G2', ['A2', 'B2']],
  ['FA', 'A1', 'A2', ['A']],
  ['FB', 'B1', 'B2', ['B']],
  ['F', 'A', 'B', ['ME']],
  ['FME', 'ME', 'SP', ['KID']],
];

describe('planRepeatedBranches', () => {
  it('keeps common ancestors once, with the way to them', () => {
    const graph = createModelGraph(model(COUSINS));
    const options = {startIndi: 'ME', toggled: new Set<string>()};
    expect(
      layout(graph, options).nodes.filter((n) => n.familyId === 'F0'),
    ).toHaveLength(2);

    const plan = planRepeatedBranches(graph, options);
    expect(plan.repeated).toEqual([
      {nodeId: 'FB', slot: 'spouseParents', targetId: 'F0'},
    ]);
    const nodes = layout(graph, options, plan.collapsed).nodes;
    for (const id of ['F0', 'F00', 'FA', 'FB']) {
      expect(nodes.filter((n) => n.familyId === id)).toHaveLength(1);
    }
  });

  it('keeps common descendants once', () => {
    const graph = createModelGraph(model(COUSINS));
    const options = {startIndi: 'G1', toggled: new Set<string>()};
    const plan = planRepeatedBranches(graph, options);
    expect(plan.repeated).toHaveLength(1);
    expect(plan.repeated[0].slot).toBe('children');
    const nodes = layout(graph, options, plan.collapsed).nodes;
    // The marriage of the cousins is under both, their children under one.
    expect(nodes.filter((n) => n.familyId === 'F')).toHaveLength(2);
    expect(nodes.filter((n) => n.familyId === 'FME')).toHaveLength(1);
  });

  it('opens a repeated branch and folds a kept one by hand', () => {
    const graph = createModelGraph(model(COUSINS));
    const options = {startIndi: 'ME'};
    const open = planRepeatedBranches(graph, {
      ...options,
      toggled: new Set(['FB:spouseParents']),
    });
    expect(open.repeated).toEqual([]);
    expect(open.collapsed.size).toBe(0);

    // The other place does not open by itself.
    const folded = planRepeatedBranches(graph, {
      ...options,
      toggled: new Set(['FA:spouseParents']),
    });
    expect([...folded.collapsed].sort()).toEqual([
      'FA:spouseParents',
      'FB:spouseParents',
    ]);
    expect(folded.repeated).toEqual([
      {nodeId: 'FB', slot: 'spouseParents', targetId: undefined},
    ]);
  });

  it('keeps the closest place when generations are limited', () => {
    // G1 is a grandfather by the mother and a great-grandfather by the father.
    const graph = createModelGraph(
      model([
        ['F00', 'GG1', 'GG2', ['G1']],
        ['F0', 'G1', 'G2', ['X', 'B']],
        ['FX', 'X', 'Y', ['A']],
        ['F', 'A', 'B', ['ME']],
      ]),
    );
    const options = {startIndi: 'ME', maxUp: 3, toggled: new Set<string>()};
    const plan = planRepeatedBranches(graph, options);
    expect(plan.repeated).toEqual([
      {nodeId: 'FX', slot: 'indiParents', targetId: 'F0'},
    ]);
    const nodes = layout(graph, options, plan.collapsed).nodes;
    expect(nodes.filter((n) => n.familyId === 'F00')).toHaveLength(1);
  });

  it('names the boxes like Topola in tangled families', () => {
    // Small random villages, always the same ones.
    let seed = 1;
    const random = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    let repeats = 0;
    for (let round = 0; round < 150; round++) {
      const fams: Fam[] = [];
      let people = Array.from({length: 6}, (_, i) => `P0_${i}`);
      for (let g = 1; g < 7; g++) {
        const next: string[] = [];
        for (let f = 0; f < 4; f++) {
          const kids = Array.from(
            {length: random(4)},
            (_, i) => `P${g}_${f}_${i}`,
          );
          const father = random(8) ? people[random(people.length)] : undefined;
          const mother = random(8) ? people[random(people.length)] : undefined;
          if (father && father === mother) {
            continue;
          }
          fams.push([`F${g}_${f}`, father, mother, kids]);
          next.push(...kids);
        }
        people = next.length > 1 ? next : [`N${g}_0`, `N${g}_1`];
      }
      const data = model(fams);
      const graph = createModelGraph(data);
      const startIndi = data.indis[random(data.indis.length)].id;
      for (const relatives of [false, true]) {
        const options = {
          startIndi,
          relatives,
          maxUp: random(2) ? 1 + random(5) : undefined,
          maxDown: random(2) ? 1 + random(5) : undefined,
        };
        const toggled = new Set<string>();
        // Click on some buttons, a few times.
        for (let click = 0; click < 5; click++) {
          const plan = planRepeatedBranches(graph, {...options, toggled});
          const result = layout(graph, options, plan.collapsed);
          const drawn = buttons(result);
          for (const key of plan.stableKeys.keys()) {
            expect(drawn.get(key), `${round} ${key}`).toBe(
              plan.collapsed.has(key) ? 'plus' : 'minus',
            );
          }
          if (!relatives) {
            expect(drawn.size).toBe(plan.stableKeys.size);
          }
          expect(new Set(plan.stableKeys.values()).size).toBe(
            plan.stableKeys.size,
          );
          if (!click && !relatives) {
            repeats += plan.repeated.length;
            // Nobody is lost, and no family has its branches drawn twice.
            const everyone = (nodes: LayoutResult['nodes']) =>
              new Set(nodes.flatMap((n) => [n.indiId, n.spouseId]));
            expect(everyone(result.nodes)).toEqual(
              everyone(layout(graph, options).nodes),
            );
            for (const slot of ['children', 'indiParents'] as const) {
              const open = result.nodes
                .filter((n) => n.expanders[slot] === 'minus')
                .map((n) => n.familyId ?? n.indiId);
              expect(new Set(open).size).toBe(open.length);
            }
          }
          const keys = [...plan.stableKeys.values()];
          if (keys.length) {
            const key = keys[random(keys.length)];
            if (!toggled.delete(key)) {
              toggled.add(key);
            }
          }
        }
      }
    }
    expect(repeats).toBeGreaterThan(20);
  });
});
