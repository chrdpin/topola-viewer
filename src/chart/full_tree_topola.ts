import ELK, {ElkExtendedEdge, ElkNode, ElkPort} from 'elkjs/lib/elk.bundled.js';
import {
  CoreTheme,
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

  for (const fam of data.fams) {
    const spouses = [fam.husb, fam.wife].filter(
      (id): id is string => !!id && personIds.has(id),
    );
    const placed = spouses.filter((id) => home.has(id));
    const fresh = spouses.filter((id) => !home.has(id));
    const nodeId = `fam:${fam.id}`;
    const node: CoupleNode = {id: nodeId, familyId: fam.id};
    if (fresh[0]) {
      node.indiId = fresh[0];
      home.set(fresh[0], {nodeId, slot: 'indiParents'});
    }
    if (fresh[1]) {
      node.spouseId = fresh[1];
      home.set(fresh[1], {nodeId, slot: 'spouseParents'});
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
  return {nodes, home, familyNode, additionalMarriages};
}

export interface TopolaFullTreeLayout {
  nodes: LayoutNode[];
  links: {
    id: string;
    kind: 'parentChild' | 'additionalMarriage';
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
  'elk.layered.spacing.nodeNodeBetweenLayers': '34',
  'elk.layered.spacing.edgeNodeBetweenLayers': '12',
  'elk.spacing.componentComponent': '60',
};

/**
 * Measures every couple with Topola's node plug-in, then lets ELK place
 * them and route the lines from the marriage boxes to the children.
 */
export async function computeTopolaFullTreeLayout(
  data: ModelData,
  plugin: NodePlugin<CoreTheme>,
  theme: CoreTheme,
  measurer: TextMeasurer,
): Promise<TopolaFullTreeLayout> {
  const graph = buildCoupleGraph(data);
  const measured = plugin.sizeNodes(
    graph.nodes.map((n) => ({
      nodeId: n.id,
      rowId: n.id,
      generation: 0,
      isRoot: false,
      indiId: n.indiId,
      spouseId: n.spouseId,
      familyId: n.familyId,
    })),
    {direction: 'down', theme, measurer, problems: []},
  );

  const elkNodes: ElkNode[] = [];
  const nodeById = new Map<string, CoupleNode>();
  for (const node of graph.nodes) {
    nodeById.set(node.id, node);
    const m = measured.get(node.id);
    if (!m) {
      continue;
    }
    const e = m.extents;
    const port = (slot: Slot, side: string): ElkPort => {
      const a = toScreen(m.anchors[slot]);
      return {
        id: `${node.id}|${slot}`,
        x: a.x + e.acrossBefore,
        y: a.y + e.alongBefore,
        width: 0,
        height: 0,
        layoutOptions: {'elk.port.side': side},
      };
    };
    elkNodes.push({
      id: node.id,
      width: e.acrossBefore + e.acrossAfter,
      height: e.alongBefore + e.alongAfter,
      layoutOptions: {'elk.portConstraints': 'FIXED_POS'},
      ports: [
        port('indiParents', 'NORTH'),
        port('spouseParents', 'NORTH'),
        port('children', 'SOUTH'),
      ],
    });
  }

  const edges: ElkExtendedEdge[] = [];
  for (const fam of data.fams) {
    const from = graph.familyNode.get(fam.id);
    if (!from || !measured.has(from)) {
      continue;
    }
    for (const child of fam.children || []) {
      const to = graph.home.get(child);
      if (to && measured.has(to.nodeId)) {
        edges.push({
          id: `${from}>${child}`,
          sources: [`${from}|children`],
          targets: [`${to.nodeId}|${to.slot}`],
        });
      }
    }
  }

  const elk = new ELK();
  const input: ElkNode = {
    id: 'root',
    layoutOptions: LAYOUT_OPTIONS,
    children: elkNodes,
    edges,
  };
  const result = await elk.layout(input);

  const nodes: LayoutNode[] = [];
  const byId = new Map<string, LayoutNode>();
  for (const elkNode of result.children || []) {
    const node = nodeById.get(elkNode.id);
    const m = measured.get(elkNode.id);
    if (!node || !m) {
      continue;
    }
    const origin = {
      x: (elkNode.x || 0) + m.extents.acrossBefore,
      y: (elkNode.y || 0) + m.extents.alongBefore,
    };
    const layoutNode = toScreenNode(node, m, origin);
    nodes.push(layoutNode);
    byId.set(layoutNode.id, layoutNode);
  }

  const links: TopolaFullTreeLayout['links'] = (result.edges || []).map(
    (edge) => ({
      id: edge.id,
      kind: 'parentChild' as const,
      points: (edge.sections || []).flatMap((s) => [
        s.startPoint,
        ...(s.bendPoints || []),
        s.endPoint,
      ]),
    }),
  );
  for (const {fromNodeId, toNodeId} of graph.additionalMarriages) {
    const a = byId.get(fromNodeId);
    const b = byId.get(toNodeId);
    if (!a || !b) {
      continue;
    }
    // From the side of the first couple to the side of the new one.
    const aMidY = a.y + a.bounds.y + a.bounds.height / 2;
    const bMidY = b.y + b.bounds.y + b.bounds.height / 2;
    const aRight = a.x + a.bounds.x + a.bounds.width;
    const aLeft = a.x + a.bounds.x;
    const bRight = b.x + b.bounds.x + b.bounds.width;
    const bLeft = b.x + b.bounds.x;
    const leftToRight = bLeft >= aRight;
    const startX = leftToRight ? aRight : aLeft;
    const endX = leftToRight ? bLeft : bRight;
    const midX = (startX + endX) / 2;
    links.push({
      id: `${fromNodeId}~${toNodeId}`,
      kind: 'additionalMarriage',
      points: [
        {x: startX, y: aMidY},
        {x: midX, y: aMidY},
        {x: midX, y: bMidY},
        {x: endX, y: bMidY},
      ],
    });
  }

  return {
    nodes,
    links,
    width: result.width || 0,
    height: result.height || 0,
  };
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
  const neighbours = new Map<string, {id: string; delta: number}[]>();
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
  const result = new Map<string, number>();
  const start = graph.home.get(startIndi)?.nodeId;
  if (!start) {
    return result;
  }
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
