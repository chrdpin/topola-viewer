import {ExpanderKey, FamilyGraph, Slot} from 'topola/core';

/**
 * Draws only once the branches that the start person reaches by several ways,
 * e.g. when two cousins have married: their common ancestors, or common
 * descendants, are then drawn once for each way.
 *
 * Topola has no such setting, but it folds the branches it is given in
 * `ViewState.collapsed`. This module finds the repeated branches and names
 * them the way Topola does: it walks the family in the same order, because the
 * ids of the boxes (`F1`, `F1:1` for a copy) depend on it.
 */

/** A branch that is not drawn here because it is drawn somewhere else. */
export interface RepeatedBranch {
  /** The box where the branch would start. */
  nodeId: string;
  slot: Slot;
  /** The box where the branch is drawn, if it is not folded away. */
  targetId?: string;
}

export interface RepeatedBranchesPlan {
  /** For `ViewState.collapsed`. */
  collapsed: Set<ExpanderKey>;
  repeated: RepeatedBranch[];
  /**
   * Name of each [+]/[-] button that stays the same when other branches are
   * opened or folded, unlike the ids of the boxes. Used in `toggled`.
   */
  stableKeys: Map<ExpanderKey, string>;
}

export interface RepeatedBranchesOptions {
  startIndi: string;
  /** Generations shown above and below the start person (undefined: all). */
  maxUp?: number;
  maxDown?: number;
  /**
   * Buttons used since the chart was opened (see `stableKeys`). A branch is
   * shown at first and a repeated one folded; the button inverts that.
   */
  toggled: ReadonlySet<string>;
  /** Whether the chart shows all relatives rather than an hourglass. */
  relatives?: boolean;
}

/** Gives `id`, then `id:1`, `id:2`, like Topola. */
class IdGenerator {
  private readonly issued = new Set<string>();

  getId(id: string): string {
    let candidate = id;
    for (let i = 1; this.issued.has(candidate); i++) {
      candidate = `${id}:${i}`;
    }
    this.issued.add(candidate);
    return candidate;
  }
}

/** A box on the way of a walk through the family. */
interface Item {
  familyId: string;
  depth: number;
  nodeId: string;
  /** Stable name of the box. */
  name: string;
  /** Whether the box is in a repeated branch that was opened by hand. */
  inCopy: boolean;
  /** Whether the box is drawn for the first time (going down). */
  first: boolean;
  /** People and families added to the path from the start by this box. */
  pathKeys: string[];
}

/**
 * Takes boxes off the stack, last one first, and keeps the people and
 * families between the start and the box in `path`, to notice loops.
 */
function walk(
  stack: (Item | {exit: string[]})[],
  path: Set<string>,
  visit: (item: Item) => void,
) {
  for (let next = stack.pop(); next; next = stack.pop()) {
    if ('exit' in next) {
      next.exit.forEach((key) => path.delete(key));
      continue;
    }
    next.pathKeys.forEach((key) => path.add(key));
    stack.push({exit: next.pathKeys});
    visit(next);
  }
}

export function planRepeatedBranches(
  graph: FamilyGraph,
  options: RepeatedBranchesOptions,
): RepeatedBranchesPlan {
  const {startIndi, toggled} = options;
  const maxUp = options.maxUp ?? Infinity;
  const maxDown = options.maxDown ?? Infinity;
  const plan: RepeatedBranchesPlan = {
    collapsed: new Set(),
    repeated: [],
    stableKeys: new Map(),
  };
  if (!graph.hasPerson(startIndi)) {
    return plan;
  }

  const partners = (familyId: string): (string | undefined)[] => {
    const [father, mother] = graph
      .getFamilyPartners(familyId)
      .map((id) => (id && graph.hasPerson(id) ? id : undefined));
    return [father, mother === father ? undefined : mother];
  };
  const children = (familyId: string) =>
    [...new Set(graph.getFamilyChildren(familyId))].filter((id) =>
      graph.hasPerson(id),
    );
  const marriages = (personId: string) =>
    [...new Set(graph.getPersonSpouseFamilies(personId))].filter(
      (id) =>
        graph.hasFamily(id) && graph.getFamilyPartners(id).includes(personId),
    );
  /** The family above a person, if it is drawn. */
  const parentFamily = (personId: string | undefined) => {
    const id = personId && graph.getPersonParentFamily(personId);
    if (!id || !graph.hasFamily(id)) {
      return undefined;
    }
    const known = partners(id).some(Boolean);
    return known || (options.relatives && children(id).length > 1)
      ? id
      : undefined;
  };

  /**
   * Decides whether the branch behind a button is drawn, and writes it down.
   */
  const isOpen = (item: Item, slot: Slot, repeated: boolean): boolean => {
    const key: ExpanderKey = `${item.nodeId}:${slot}`;
    const stableKey = `${item.name}:${slot}`;
    plan.stableKeys.set(key, stableKey);
    const open = toggled.has(stableKey) === repeated;
    if (!open) {
      plan.collapsed.add(key);
    }
    return open;
  };

  const ids = new IdGenerator();
  const targets = new Map<string, string>();
  const missing: {branch: RepeatedBranch; target: string}[] = [];
  const addRepeated = (item: Item, slot: Slot, target: string) =>
    missing.push({branch: {nodeId: item.nodeId, slot}, target});

  // Going down. The way that keeps the children of a family is the shortest
  // one, found by walking generation by generation.
  const startMarriages = marriages(startIndi);
  const keptDown = new Map<string, string>(
    startMarriages.map((id) => [id, 'start']),
  );
  const keptQueue = startMarriages.map((id) => ({id, depth: 0}));
  for (const {id, depth} of keptQueue) {
    if (depth >= maxDown) {
      continue;
    }
    for (const childId of children(id)) {
      for (const marriage of marriages(childId)) {
        if (!keptDown.has(marriage)) {
          keptDown.set(marriage, `${id}>${childId}`);
          keptQueue.push({id: marriage, depth: depth + 1});
        }
      }
    }
  }

  const path = new Set<string>();
  const down: (Item | {exit: string[]})[] = startMarriages.map((familyId) => ({
    familyId,
    depth: 0,
    nodeId: ids.getId(familyId),
    name: familyId,
    inCopy: false,
    first: true,
    pathKeys: [
      `f:${familyId}`,
      ...partners(familyId).flatMap((id) => (id ? [`p:${id}`] : [])),
    ],
  }));
  const rootId = startMarriages.length ? startMarriages[0] : startIndi;
  if (!startMarriages.length) {
    ids.getId(startIndi);
  }
  walk(down, path, (item) => {
    const drawn = children(item.familyId).filter((id) => !path.has(`p:${id}`));
    if (item.first && !item.inCopy) {
      targets.set(`down:${item.familyId}`, item.nodeId);
    }
    if (!drawn.length || item.depth + 1 > maxDown) {
      return;
    }
    const repeated = !item.first && !item.inCopy;
    if (!isOpen(item, 'children', repeated)) {
      if (repeated) {
        addRepeated(item, 'children', `down:${item.familyId}`);
      }
      return;
    }
    const inCopy = item.inCopy || repeated;
    for (const childId of drawn) {
      const all = marriages(childId);
      const kept = all.filter((id) => !path.has(`f:${id}`));
      if (!kept.length) {
        ids.getId(childId);
      }
      for (const familyId of kept) {
        const way = `${item.familyId}>${childId}`;
        const first = !inCopy && keptDown.get(familyId) === way;
        down.push({
          familyId,
          depth: item.depth + 1,
          nodeId: ids.getId(familyId),
          name: first ? familyId : `${item.name}>${childId}>${familyId}`,
          inCopy,
          first,
          pathKeys: [`p:${childId}`, `f:${familyId}`],
        });
      }
    }
  });

  // Going up, in the same way.
  const UP_SLOTS = ['indiParents', 'spouseParents'] as const;
  /** The two people of a box, in the order of UP_SLOTS. */
  const people = (familyId: string | undefined, isStart: boolean) => {
    if (!familyId) {
      return [startIndi, undefined];
    }
    const [father, mother] = partners(familyId);
    if (!isStart) {
      return [father, mother];
    }
    const spouse = father === startIndi ? mother : father;
    // The ancestors of the spouses are shown when there is only one.
    return [startIndi, startMarriages.length > 1 ? undefined : spouse];
  };
  const keptUp = new Map<string, string>();
  const upQueue: {id: string | undefined; depth: number}[] = [
    {id: startMarriages[0], depth: 0},
  ];
  for (const {id, depth} of upQueue) {
    if (depth >= maxUp) {
      continue;
    }
    people(id, depth === 0).forEach((personId, i) => {
      const parents = parentFamily(personId);
      if (parents && parents !== startMarriages[0] && !keptUp.has(parents)) {
        keptUp.set(parents, `${id ?? startIndi}:${UP_SLOTS[i]}`);
        upQueue.push({id: parents, depth: depth + 1});
      }
    });
  }

  path.clear();
  const up: (Item | {exit: string[]})[] = [
    {
      familyId: startMarriages[0] ?? '',
      depth: 0,
      nodeId: rootId,
      name: rootId,
      inCopy: false,
      first: true,
      pathKeys: startMarriages.length ? [`f:${startMarriages[0]}`] : [],
    },
  ];
  walk(up, path, (item) => {
    const both = people(item.familyId || undefined, item.depth === 0);
    // Topola names the box above the mother first, then the father's.
    for (const i of [1, 0]) {
      const personId = both[i];
      const slot = UP_SLOTS[i];
      const familyId = parentFamily(personId);
      if (
        !familyId ||
        path.has(`f:${familyId}`) ||
        path.has(`p:${personId}`) ||
        item.depth + 1 > maxUp
      ) {
        continue;
      }
      const first =
        !item.inCopy &&
        keptUp.get(familyId) === `${item.familyId || startIndi}:${slot}`;
      const repeated = !first && !item.inCopy;
      if (!isOpen(item, slot, repeated)) {
        if (repeated) {
          addRepeated(item, slot, `up:${familyId}`);
        }
        continue;
      }
      const nodeId = ids.getId(familyId);
      if (first) {
        targets.set(`up:${familyId}`, nodeId);
      }
      up.push({
        familyId,
        depth: item.depth + 1,
        nodeId,
        name: first ? familyId : `${item.name}>${slot}>${familyId}`,
        inCopy: !first,
        first,
        pathKeys: [`p:${personId}`, `f:${familyId}`],
      });
    }
  });

  plan.repeated = missing.map(({branch, target}) => ({
    ...branch,
    targetId: targets.get(target),
  }));
  return plan;
}
