import {ElkExtendedEdge, ElkNode} from 'elkjs/lib/elk-api.js';
import {ModelData, PersonRecord} from 'topola/model';
import {runElkLayout} from './elk_layout';

/** Size of a person box in the "whole tree" chart. */
export const PERSON_WIDTH = 170;
export const PERSON_HEIGHT = 54;
/** Size of the small dot that joins parents to their children. */
export const FAMILY_SIZE = 8;

export interface LaidOutPerson {
  id: string;
  x: number;
  y: number;
  person: PersonRecord;
}

export interface LaidOutFamily {
  id: string;
  x: number;
  y: number;
}

export interface LaidOutEdge {
  id: string;
  /** Points of the orthogonal polyline, start and end included. */
  points: {x: number; y: number}[];
}

export interface FullTreeLayout {
  persons: LaidOutPerson[];
  families: LaidOutFamily[];
  edges: LaidOutEdge[];
  width: number;
  height: number;
}

const LAYOUT_OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.layering.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.spacing.nodeNode': '24',
  'elk.layered.spacing.nodeNodeBetweenLayers': '36',
  'elk.layered.spacing.edgeNodeBetweenLayers': '16',
  'elk.separateConnectedComponents': 'true',
  'elk.spacing.componentComponent': '80',
};

/** Node ids of families are prefixed so they never collide with persons. */
function famNodeId(famId: string) {
  return `fam:${famId}`;
}

/**
 * Builds the ELK graph for every person and family of the file.
 *
 * Each family is a small node: both parents point to it and it points to each
 * child, so spouses end up side by side and children one layer below.
 */
export function buildElkGraph(data: ModelData): ElkNode {
  const personIds = new Set(data.indis.map((indi) => indi.id));
  const children: ElkNode[] = data.indis.map((indi) => ({
    id: indi.id,
    width: PERSON_WIDTH,
    height: PERSON_HEIGHT,
  }));
  const edges: ElkExtendedEdge[] = [];
  for (const fam of data.fams) {
    const famId = famNodeId(fam.id);
    const members = [fam.husb, fam.wife, ...(fam.children || [])].filter(
      (id): id is string => !!id && personIds.has(id),
    );
    if (members.length === 0) {
      continue;
    }
    children.push({id: famId, width: FAMILY_SIZE, height: FAMILY_SIZE});
    for (const parent of [fam.husb, fam.wife]) {
      if (parent && personIds.has(parent)) {
        edges.push({
          id: `${parent}>${famId}`,
          sources: [parent],
          targets: [famId],
        });
      }
    }
    for (const child of fam.children || []) {
      if (personIds.has(child)) {
        edges.push({
          id: `${famId}>${child}`,
          sources: [famId],
          targets: [child],
        });
      }
    }
  }
  return {id: 'root', layoutOptions: LAYOUT_OPTIONS, children, edges};
}

/** Computes the position of every person of the file. */
export async function computeFullTreeLayout(
  data: ModelData,
): Promise<FullTreeLayout> {
  const result = await runElkLayout(buildElkGraph(data));
  const personMap = new Map(data.indis.map((indi) => [indi.id, indi]));

  const persons: LaidOutPerson[] = [];
  const families: LaidOutFamily[] = [];
  for (const node of result.children || []) {
    const person = personMap.get(node.id);
    if (person) {
      persons.push({id: node.id, x: node.x || 0, y: node.y || 0, person});
    } else {
      families.push({id: node.id, x: node.x || 0, y: node.y || 0});
    }
  }
  const edges: LaidOutEdge[] = (result.edges || []).map((edge) => ({
    id: edge.id,
    points: (edge.sections || []).flatMap((section) => [
      section.startPoint,
      ...(section.bendPoints || []),
      section.endPoint,
    ]),
  }));
  return {
    persons,
    families,
    edges,
    width: result.width || 0,
    height: result.height || 0,
  };
}
