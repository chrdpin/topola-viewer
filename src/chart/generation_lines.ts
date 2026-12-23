import {IntlShape} from 'react-intl';

/** A row of one generation: its top and bottom. */
export interface Row {
  /** Generation counted from the selected person (parents -1, children +1). */
  generation: number;
  top: number;
  bottom: number;
}

/** Colours of the boundaries, one after the other from the top. */
const COLORS = [
  '#d9480f',
  '#2b8a3e',
  '#1971c2',
  '#9c36b5',
  '#e67700',
  '#0c8599',
];

/** Name of a generation, from the selected person's point of view. */
export function generationLabel(
  generation: number,
  intl: IntlShape,
  name?: string,
): string {
  const message = (id: string, defaultMessage: string, values = {}) =>
    intl.formatMessage({id, defaultMessage}, values);
  switch (generation) {
    case 0:
      return name
        ? message('generation.row.0', 'Generation of {name}', {name})
        : message('generation.row.same', 'Same generation');
    case -1:
      return message('generation.row.parents', 'Parents');
    case -2:
      return message('generation.row.grandparents', 'Grandparents');
    case -3:
      return message('generation.row.greatgrandparents', 'Great-grandparents');
    case 1:
      return message('generation.row.children', 'Children');
    case 2:
      return message('generation.row.grandchildren', 'Grandchildren');
    case 3:
      return message(
        'generation.row.greatgrandchildren',
        'Great-grandchildren',
      );
    default:
      return message('generation.row.other', 'Generation {n}', {
        n: generation > 0 ? `+${generation}` : `−${-generation}`,
      });
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Colour of the boundary under a row and of its name (rows from the top). */
export function rowColor(index: number): string {
  return COLORS[index % COLORS.length];
}

/** Rows sorted from the top. */
export function sortRows<T extends Row>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => a.top - b.top);
}

/**
 * Draws a coloured dashed line between each two rows of generations, across
 * the chart from `left` to `right`.
 */
export function drawGenerationLines(
  group: Element,
  rows: Row[],
  left: number,
  right: number,
) {
  while (group.firstChild) {
    group.removeChild(group.firstChild);
  }
  const doc = group.ownerDocument;
  const sorted = sortRows(rows);
  sorted.forEach((row, i) => {
    const next = sorted[i + 1];
    if (!next) {
      return;
    }
    const y = (row.bottom + next.top) / 2;
    const line = doc.createElementNS(SVG_NS, 'line');
    line.setAttribute('class', 'generation-line');
    line.setAttribute('x1', String(left));
    line.setAttribute('x2', String(right));
    line.setAttribute('y1', String(y));
    line.setAttribute('y2', String(y));
    line.setAttribute('stroke', rowColor(i));
    group.appendChild(line);
  });
}

/** Style of the lines, inside `scope`. */
export function generationLinesCss(scope: string): string {
  return `${scope} .generation-line { stroke-width: 2; stroke-dasharray: 8 6; opacity: 0.85; }`;
}

/** A name of a generation, at the height of its row on screen. */
export interface GenerationLabelPosition {
  /** Middle of the row, in pixels from the top of the chart area. */
  y: number;
  text: string;
  color: string;
}
