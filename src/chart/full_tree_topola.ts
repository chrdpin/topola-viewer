import {ElkExtendedEdge, ElkNode, ElkPort} from 'elkjs/lib/elk-api.js';
import {
  CoreTheme,
  LayoutLink,
  LayoutNode,
  MeasuredNode,
  NodePlugin,
  Point,
  Slot,
  StyleScheme,
  TextMeasurer,
  ViewState,
} from 'topola/core';
import {ModelData} from 'topola/model';
import {runElkLayout} from './elk_layout';

/**
 * The "whole tree" chart drawn with Topola's own boxes, like the hourglass
 * chart: a node is a couple (two person boxes and the marriage box between
 * them), measured and drawn by Topola's node plug-in and placed by ELK.
 */

/** Same values as Topola's DEFAULT_CORE_THEME, which is not exported. */
export const TOPOLA_CORE_THEME: CoreTheme = {
  fontFamily: 'Montserrat, verdana, arial, sans-serif',
  siblingSpacing: 15,
  generationSpacing: 34,
  margin: 15,
  linkColor: '#000000',
  linkStrokeWidth: 1,
  additionalMarriageDash: '2',
};

export interface CoupleNode {
  id: string;
  indiId?: string;
  spouseId?: string;
  familyId?: string;
}

export interface CoupleGraph {
  nodes: CoupleNode[];
  /** Where each person is drawn: the node and the slot of their parents. */
  home: Map<string, {nodeId: string; slot: Slot}>;
  /** Node of each family, the one that holds its marriage box. */
  familyNode: Map<string, string>;
  /** A person married again: from the node of their first marriage. */
  additionalMarriages: {fromNodeId: string; toNodeId: string}[];
  /** Nodes drawn side by side, in order: a person and their marriages. */
  groups: string[][];
}

/**
 * Groups the persons into couples. Each person is drawn once, with their
 * first spouse; a later spouse gets a node of their own, joined to the first
 * one by a dashed line, as in the hourglass chart.
 */
export function buildCoupleGraph(data: ModelData): CoupleGraph {
  const personIds = new Set(data.indis.map((indi) => indi.id));
  const nodes: CoupleNode[] = [];
  const home = new Map<string, {nodeId: string; slot: Slot}>();
  const familyNode = new Map<string, string>();
  const additionalMarriages: {fromNodeId: string; toNodeId: string}[] = [];
  const marriageCount = new Map<string, number>();
  for (const fam of data.fams) {
    for (const id of [fam.husb, fam.wife]) {
      if (id) {
        marriageCount.set(id, (marriageCount.get(id) || 0) + 1);
      }
    }
  }

  for (const fam of data.fams) {
    const spouses = [fam.husb, fam.wife].filter(
      (id): id is string => !!id && personIds.has(id),
    );
    const placed = spouses.filter((id) => home.has(id));
    const fresh = spouses.filter((id) => !home.has(id));
    // A person who married again goes on the right, next to the node of
    // their other marriage.
    if (
      fresh.length === 2 &&
      (marriageCount.get(fresh[0]) || 0) > (marriageCount.get(fresh[1]) || 0)
    ) {
      fresh.reverse();
    }
    const nodeId = `fam:${fam.id}`;
    const node: CoupleNode = {id: nodeId, familyId: fam.id};
    if (fresh.length === 1 && placed.length === 1) {
      // The new spouse of someone already drawn: alone, on the right.
      node.spouseId = fresh[0];
      home.set(fresh[0], {nodeId, slot: 'spouseParents'});
    } else if (!fresh.length && placed.length) {
      // Another family of persons already drawn, e.g. with an unknown
      // spouse: they are drawn again, as in the hourglass chart, so that the
      // children's links start from a box and not from an empty spot.
      node.indiId = placed[0];
      node.spouseId = placed[1];
    } else {
      if (fresh[0]) {
        node.indiId = fresh[0];
        home.set(fresh[0], {nodeId, slot: 'indiParents'});
      }
      if (fresh[1]) {
        node.spouseId = fresh[1];
        home.set(fresh[1], {nodeId, slot: 'spouseParents'});
      }
    }
    nodes.push(node);
    familyNode.set(fam.id, nodeId);
    for (const id of placed) {
      const from = home.get(id);
      if (from) {
        additionalMarriages.push({fromNodeId: from.nodeId, toNodeId: nodeId});
      }
    }
  }
  for (const indi of data.indis) {
    if (!home.has(indi.id)) {
      const nodeId = `indi:${indi.id}`;
      nodes.push({id: nodeId, indiId: indi.id});
      home.set(indi.id, {nodeId, slot: 'indiParents'});
    }
  }
  return {
    nodes,
    home,
    familyNode,
    additionalMarriages,
    groups: groupNodes(nodes, additionalMarriages),
  };
}

/**
 * Puts the nodes joined by a remarriage into one group, drawn side by side
 * in one row, so that the dashed line between them stays short.
 */
function groupNodes(
  nodes: CoupleNode[],
  additionalMarriages: {fromNodeId: string; toNodeId: string}[],
): string[][] {
  const parent = new Map(nodes.map((n) => [n.id, n.id]));
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) {
      root = parent.get(root) || root;
    }
    parent.set(id, root);
    return root;
  };
  for (const {fromNodeId, toNodeId} of additionalMarriages) {
    parent.set(find(toNodeId), find(fromNodeId));
  }
  const groups = new Map<string, string[]>();
  for (const node of nodes) {
    const root = find(node.id);
    const group = groups.get(root) || [];
    group.push(node.id);
    groups.set(root, group);
  }
  return [...groups.values()];
}

/** The rows of generations, from the top, when they are aligned. */
export interface GenerationRow {
  /** Generation counted from the top of the tree of this row (0, 1, …). */
  generation: number;
  top: number;
  bottom: number;
}

export interface TopolaFullTreeLayout {
  nodes: LayoutNode[];
  /** Set when the generations are aligned: one row per generation. */
  rows?: GenerationRow[];
  /** Generation of each node, counted like the rows (aligned layout only). */
  generations?: Map<string, number>;
  links: {
    id: string;
    kind: 'parentChild' | 'additionalMarriage';
    /** For a parent-child link, the child. */
    childIndiId?: string;
    points: Point[];
  }[];
  width: number;
  height: number;
}

/** Converts a point of a measured node to screen offsets (chart going down). */
function toScreen(p: {along: number; across: number}): Point {
  return {x: p.across, y: p.along};
}

function toScreenNode(
  node: CoupleNode,
  m: MeasuredNode,
  origin: Point,
): LayoutNode {
  const e = m.extents;
  const anchors = {
    indiParents: toScreen(m.anchors.indiParents),
    spouseParents: toScreen(m.anchors.spouseParents),
    children: toScreen(m.anchors.children),
  };
  return {
    id: node.id,
    generation: 0,
    isRoot: false,
    ...(node.indiId ? {indiId: node.indiId} : {}),
    ...(node.spouseId ? {spouseId: node.spouseId} : {}),
    ...(node.familyId ? {familyId: node.familyId} : {}),
    x: origin.x,
    y: origin.y,
    bounds: {
      x: -e.acrossBefore,
      y: -e.alongBefore,
      width: e.acrossBefore + e.acrossAfter,
      height: e.alongBefore + e.alongAfter,
    },
    extents: {...e},
    anchors,
    expanderAnchors: anchors,
    expanders: {},
    // Regions are (x = across, y = along) in the abstract space.
    regions: m.regions.map((r) => ({...r})),
  };
}

const LAYOUT_OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.layering.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.spacing.nodeNode': '15',
  // Room between the rows, so that the horizontal parts of the links run
  // clearly apart from the boxes and from each other.
  'elk.layered.spacing.nodeNodeBetweenLayers': '44',
  'elk.layered.spacing.edgeNodeBetweenLayers': '22',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '14',
  // The children of a family share one line, as in the hourglass chart.
  'elk.layered.mergeEdges': 'true',
  'elk.spacing.componentComponent': '60',
};

/** Gap between the nodes of a group, as between spouses' marriages. */
const GROUP_GAP = 24;

/**
 * Measures every couple with Topola's node plug-in, then lets ELK place
 * them and route the lines from the marriage boxes to the children. The
 * nodes of a group (a person and their remarriages) are one ELK node.
 */
export async function computeTopolaFullTreeLayout(
  data: ModelData,
  plugin: NodePlugin<CoreTheme>,
  theme: CoreTheme,
  measurer: TextMeasurer,
  options: {alignGenerations?: boolean} = {},
): Promise<TopolaFullTreeLayout> {
  const graph = buildCoupleGraph(data);
  const groupOf = new Map<string, string>();
  graph.groups.forEach((group, i) =>
    group.forEach((id) => groupOf.set(id, `group:${i}`)),
  );
  const generations = options.alignGenerations
    ? layoutGenerations(data, graph)
    : undefined;
  // The nodes of a group are drawn in one row: the row of the oldest one.
  graph.groups.forEach((group) => {
    if (generations && group.length > 1) {
      const gen = Math.min(...group.map((id) => generations.get(id) ?? 0));
      group.forEach((id) => generations.set(id, gen));
    }
  });
  const measured = plugin.sizeNodes(
    graph.nodes.map((n) => ({
      nodeId: n.id,
      // One row per group: Topola gives its person boxes the same height.
      rowId: groupOf.get(n.id) || n.id,
      generation: 0,
      isRoot: false,
      indiId: n.indiId,
      spouseId: n.spouseId,
      familyId: n.familyId,
    })),
    {direction: 'down', theme, measurer, problems: []},
  );

  // Place the nodes of each group side by side, persons on one line.
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  /** Origin of each node inside its group. */
  const offset = new Map<string, Point>();
  const elkNodes: ElkNode[] = [];
  /** Generation of each group, in the aligned layout. */
  const groupGeneration = (members: string[]) =>
    Math.min(...members.map((id) => generations?.get(id) ?? 0));
  /** Height of the tallest person box of each generation. */
  const tallest = new Map<number, number>();
  if (generations) {
    graph.groups.forEach((group) => {
      const members = group.filter((id) => measured.has(id));
      if (members.length) {
        const gen = groupGeneration(members);
        const seam = Math.max(
          ...members.map((id) => measured.get(id)?.extents.alongBefore ?? 0),
        );
        tallest.set(gen, Math.max(tallest.get(gen) ?? 0, seam));
      }
    });
  }
  graph.groups.forEach((group, i) => {
    const members = group.filter((id) => measured.has(id));
    if (!members.length) {
      return;
    }
    const sizes = members.map(
      (id) => (measured.get(id) as MeasuredNode).extents,
    );
    const personHeight = Math.max(...sizes.map((e) => e.alongBefore));
    const generation = generations ? groupGeneration(members) : 0;
    // Aligned generations: room above the smaller boxes, so that the middle
    // of every person box of a generation is on one line.
    const padding = generations
      ? ((tallest.get(generation) ?? personHeight) - personHeight) / 2
      : 0;
    const seam = personHeight + padding;
    const below = Math.max(...sizes.map((e) => e.alongAfter));
    let x = 0;
    const ports: ElkPort[] = [];
    members.forEach((id, j) => {
      const m = measured.get(id) as MeasuredNode;
      const origin = {x: x + m.extents.acrossBefore, y: seam};
      offset.set(id, origin);
      x += m.extents.acrossBefore + m.extents.acrossAfter + GROUP_GAP;
      const port = (slot: Slot, side: string): ElkPort => {
        const a = toScreen(m.anchors[slot]);
        return {
          id: `${id}|${slot}`,
          x: origin.x + a.x,
          y: origin.y + a.y,
          width: 0,
          height: 0,
          layoutOptions: {'elk.port.side': side},
        };
      };
      ports.push(
        port('indiParents', 'NORTH'),
        port('spouseParents', 'NORTH'),
        port('children', 'SOUTH'),
      );
      if (j === members.length - 1) {
        x -= GROUP_GAP;
      }
    });
    elkNodes.push({
      id: `group:${i}`,
      width: x,
      height: seam + below,
      // Aligned generations: one layer per generation, from its position.
      ...(generations
        ? {x: generation * GENERATION_STEP, y: generation * GENERATION_STEP}
        : {}),
      layoutOptions: {
        'elk.portConstraints': 'FIXED_POS',
        ...(generations ? {'elk.alignment': 'TOP'} : {}),
      },
      ports,
    });
  });

  const edges: ElkExtendedEdge[] = [];
  /** Child of each parent-child link, for the confidence of the link. */
  const childOfEdge = new Map<string, string>();
  /** Node of the parents of each parent-child link. */
  const parentOfEdge = new Map<string, string>();
  for (const fam of data.fams) {
    const from = graph.familyNode.get(fam.id);
    if (!from || !measured.has(from)) {
      continue;
    }
    for (const child of fam.children || []) {
      const to = graph.home.get(child);
      if (to && measured.has(to.nodeId)) {
        const id = `${from}>${child}`;
        childOfEdge.set(id, child);
        parentOfEdge.set(id, from);
        edges.push({
          id,
          sources: [`${from}|children`],
          targets: [`${to.nodeId}|${to.slot}`],
        });
      }
    }
  }

  const input: ElkNode = {
    id: 'root',
    layoutOptions: generations
      ? {
          ...LAYOUT_OPTIONS,
          'elk.layered.layering.strategy': 'INTERACTIVE',
          'elk.layered.cycleBreaking.strategy': 'INTERACTIVE',
          // One row of generations for the whole drawing, not one per tree.
          'elk.separateConnectedComponents': 'false',
        }
      : LAYOUT_OPTIONS,
    children: elkNodes,
    edges,
  };
  const result = await runElkLayout(input);

  const groupPosition = new Map(
    (result.children || []).map((g) => [g.id, {x: g.x || 0, y: g.y || 0}]),
  );
  const nodes: LayoutNode[] = [];
  const byId = new Map<string, LayoutNode>();
  for (const [id, inGroup] of offset) {
    const node = nodeById.get(id);
    const m = measured.get(id);
    const group = groupPosition.get(groupOf.get(id) || '');
    if (!node || !m || !group) {
      continue;
    }
    const layoutNode = toScreenNode(node, m, {
      x: group.x + inGroup.x,
      y: group.y + inGroup.y,
    });
    nodes.push(layoutNode);
    byId.set(id, layoutNode);
  }

  const famById = new Map(data.fams.map((fam) => [fam.id, fam]));
  const links: TopolaFullTreeLayout['links'] = (result.edges || []).map(
    (edge) => {
      const points = (edge.sections || []).flatMap((s) => [
        s.startPoint,
        ...(s.bendPoints || []),
        s.endPoint,
      ]);
      // Without a marriage box, the line starts lower than the parents'
      // boxes (where that box would be): draw it up to their bottom edge.
      const parents = byId.get(parentOfEdge.get(edge.id) || '');
      const fam = famById.get(nodeById.get(parents?.id || '')?.familyId || '');
      const start = points[0];
      if (parents && start && fam && !fam.marriage && start.y > parents.y + 1) {
        points.unshift({x: start.x, y: parents.y});
      }
      return {
        id: edge.id,
        kind: 'parentChild' as const,
        childIndiId: childOfEdge.get(edge.id),
        points,
      };
    },
  );
  // A short dashed line to the node of each other marriage, from its
  // neighbour on the left: the marriages of a person follow each other.
  for (const {toNodeId} of graph.additionalMarriages) {
    const b = byId.get(toNodeId);
    const group = graph.groups.find((g) => g.includes(toNodeId)) || [];
    const left = group
      .map((id) => byId.get(id))
      .filter((n): n is LayoutNode => !!n && !!b && n.x < b.x)
      .sort((n1, n2) => n2.x - n1.x)[0];
    if (!b || !left) {
      continue;
    }
    const y =
      left.y - Math.min(left.extents.alongBefore, b.extents.alongBefore) / 2;
    // From person box to person box: a marriage box wider than the person
    // above it reaches further out, and the line would stop in the void.
    const persons = (n: LayoutNode) =>
      n.regions.filter((r) => r.kind === 'person');
    const from = Math.max(
      ...persons(left).map((r) => left.x + r.x + r.width),
      -Infinity,
    );
    const to = Math.min(...persons(b).map((r) => b.x + r.x), Infinity);
    links.push({
      id: `${left.id}~${toNodeId}`,
      kind: 'additionalMarriage',
      points: [
        {
          x: Number.isFinite(from)
            ? from
            : left.x + left.bounds.x + left.bounds.width,
          y,
        },
        {x: Number.isFinite(to) ? to : b.x + b.bounds.x, y},
      ],
    });
  }

  return {
    nodes,
    links,
    width: result.width || 0,
    height: result.height || 0,
    ...(generations
      ? alignedRows(nodes, generations, groupOf, groupPosition)
      : {}),
  };
}

/** Far enough apart that ELK puts each generation in a layer of its own. */
const GENERATION_STEP = 100000;

/**
 * The rows that ELK has made, one per layer, with the generation of most of
 * their nodes. A family whose generation does not fit (a cousin married to
 * someone of another generation) is put lower by ELK: it takes the
 * generation of the row it is in.
 */
function alignedRows(
  nodes: LayoutNode[],
  generations: Map<string, number>,
  groupOf: Map<string, string>,
  groupPosition: Map<string, Point>,
): {rows: GenerationRow[]; generations: Map<string, number>} {
  const byLayer = new Map<number, LayoutNode[]>();
  for (const node of nodes) {
    const layerY = Math.round(
      groupPosition.get(groupOf.get(node.id) || '')?.y ?? node.y,
    );
    byLayer.set(layerY, [...(byLayer.get(layerY) || []), node]);
  }
  const rows: GenerationRow[] = [];
  const rowGenerations = new Map<string, number>();
  for (const layerY of [...byLayer.keys()].sort((a, b) => a - b)) {
    const layerNodes = byLayer.get(layerY) as LayoutNode[];
    const count = new Map<number, number>();
    for (const node of layerNodes) {
      const gen = generations.get(node.id) ?? 0;
      count.set(gen, (count.get(gen) ?? 0) + 1);
    }
    const generation = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
    layerNodes.forEach((node) => rowGenerations.set(node.id, generation));
    const top = Math.min(...layerNodes.map((n) => n.y + n.bounds.y));
    const bottom = Math.max(
      ...layerNodes.map((n) => n.y + n.bounds.y + n.bounds.height),
    );
    // A layer that ELK has added for families pushed down: part of the
    // generation above it, with no boundary in between.
    const previous = rows[rows.length - 1];
    if (previous?.generation === generation) {
      previous.bottom = Math.max(previous.bottom, bottom);
    } else {
      rows.push({generation, top, bottom});
    }
  }
  return {rows, generations: rowGenerations};
}

/**
 * Generation of every node for the aligned layout: counted from the oldest
 * generation of its tree (0), whoever is selected, so that the layout does
 * not change with the selection.
 */
export function layoutGenerations(
  data: ModelData,
  graph: CoupleGraph,
): Map<string, number> {
  const neighbours = generationNeighbours(data, graph);
  const result = new Map<string, number>();
  for (const node of graph.nodes) {
    if (result.has(node.id)) {
      continue;
    }
    const component = generationsFrom(node.id, neighbours);
    const min = Math.min(...component.values());
    component.forEach((gen, id) => result.set(id, gen - min));
  }
  return result;
}

/**
 * Generation of every node counted from the node of `startIndi` (parents -1,
 * children +1), for the "color by generation" scheme. Nodes not connected to
 * that person count as generation 0.
 */
export function nodeGenerations(
  data: ModelData,
  graph: CoupleGraph,
  startIndi: string,
): Map<string, number> {
  const start = graph.home.get(startIndi)?.nodeId;
  if (!start) {
    return new Map();
  }
  return generationsFrom(start, generationNeighbours(data, graph));
}

type Neighbours = Map<string, {id: string; delta: number}[]>;

/** Links between nodes: +1 to a child's node, -1 to a parents' node. */
function generationNeighbours(data: ModelData, graph: CoupleGraph): Neighbours {
  const neighbours: Neighbours = new Map();
  const add = (from: string, to: string, delta: number) => {
    const list = neighbours.get(from) || [];
    list.push({id: to, delta});
    neighbours.set(from, list);
  };
  for (const fam of data.fams) {
    const from = graph.familyNode.get(fam.id);
    for (const child of fam.children || []) {
      const to = graph.home.get(child)?.nodeId;
      if (from && to) {
        add(from, to, 1);
        add(to, from, -1);
      }
    }
  }
  for (const {fromNodeId, toNodeId} of graph.additionalMarriages) {
    add(fromNodeId, toNodeId, 0);
    add(toNodeId, fromNodeId, 0);
  }
  return neighbours;
}

/** Generations of the nodes reached from `start` (generation 0). */
function generationsFrom(
  start: string,
  neighbours: Neighbours,
): Map<string, number> {
  const result = new Map<string, number>();
  result.set(start, 0);
  const queue: {id: string; gen: number}[] = [{id: start, gen: 0}];
  for (let i = 0; i < queue.length; i++) {
    const {id, gen} = queue[i];
    for (const next of neighbours.get(id) || []) {
      if (!result.has(next.id)) {
        result.set(next.id, gen + next.delta);
        queue.push({id: next.id, gen: gen + next.delta});
      }
    }
  }
  return result;
}

/** Like Topola's own toClassToken: keeps only what a class name allows. */
export function toClassToken(token: string): string {
  const clean = token.replace(/[^a-zA-Z0-9_-]/g, '');
  return /^(\d|-\d|-$)/.test(clean) ? `_${clean}` : clean;
}

/** Classes that the style schemes give to a person or family box. */
export function schemeClasses(
  schemes: readonly StyleScheme[],
  kind: 'person' | 'family',
  entityId: string,
  nodeId: string,
  generation: number,
  viewState: ViewState,
): string[] {
  const tokens: string[] = [];
  for (const scheme of schemes) {
    const raw =
      kind === 'person'
        ? scheme.classifyPerson?.({
            personId: entityId,
            nodeId,
            generation,
            viewState,
          })
        : scheme.classifyFamily?.({
            familyId: entityId,
            nodeId,
            generation,
            viewState,
          });
    const clean = raw && toClassToken(raw);
    if (clean) {
      tokens.push(clean);
    }
  }
  return tokens;
}

/** Classes that the style schemes give to the line from parents to a child. */
export function linkClasses(
  schemes: readonly StyleScheme[],
  childIndiId: string | undefined,
  viewState: ViewState,
): string[] {
  if (!childIndiId) {
    return [];
  }
  const link = {kind: 'parentChild', childIndiId} as LayoutLink;
  const tokens: string[] = [];
  for (const scheme of schemes) {
    const raw = scheme.classifyLink?.({link, viewState});
    const clean = raw && toClassToken(raw);
    if (clean) {
      tokens.push(clean);
    }
  }
  return tokens;
}
