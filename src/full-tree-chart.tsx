import {SegmentedControl} from '@mantine/core';
import {select} from 'd3-selection';
import {ZoomBehavior, zoom, zoomIdentity} from 'd3-zoom';
import {useEffect, useRef, useState} from 'react';
import {useIntl} from 'react-intl';
import {DateOrRange, ModelData, PersonRecord} from 'topola/model';
import {
  FAMILY_SIZE,
  FullTreeLayout,
  PERSON_HEIGHT,
  PERSON_WIDTH,
  computeFullTreeLayout,
} from './chart/full_tree_layout';
import {IndiInfo} from './util/gedcom_util';

/** Look of the person boxes. */
export type FullTreeStyle = 'hourglass' | 'donatso';

const STYLE_STORAGE_KEY = 'fullTreeStyle';

export interface FullTreeChartProps {
  data: ModelData;
  selection: IndiInfo;
  onSelection: (indiInfo: IndiInfo) => void;
  /** Called once after the initial chart render completes. */
  onFirstRender?: () => void;
}

function year(event?: DateOrRange): string {
  const date = event?.date || event?.dateRange?.from || event?.dateRange?.to;
  if (!date?.year) {
    return '';
  }
  return `${date.qualifier === 'abt' ? '~' : ''}${date.year}`;
}

function lifeSpan(person: PersonRecord): string {
  const birth = year(person.birth);
  const death = year(person.death);
  if (!birth && !death) {
    return '';
  }
  return `${birth || '?'} – ${death}`;
}

/** Cuts a text so that it fits in a box of the given width. */
function fit(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

function personClass(person: PersonRecord, style: FullTreeStyle) {
  const sex =
    person.sex === 'M' ? 'male' : person.sex === 'F' ? 'female' : 'unknown';
  return `full-tree-person ${style} ${sex}`;
}

function readStoredStyle(): FullTreeStyle {
  try {
    return localStorage.getItem(STYLE_STORAGE_KEY) === 'donatso'
      ? 'donatso'
      : 'hourglass';
  } catch {
    return 'hourglass';
  }
}

/**
 * Shows every person of the file at once, laid out automatically with ELK.
 * Unlike the other charts it is not centered on one person: the selected
 * person is only highlighted and zoomed to.
 */
export function FullTreeChart(props: FullTreeChartProps) {
  const intl = useIntl();
  const [layout, setLayout] = useState<FullTreeLayout>();
  const [error, setError] = useState<string>();
  const [style, setStyle] = useState<FullTreeStyle>(readStoredStyle);
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown>>(undefined);
  const firstRenderDone = useRef(false);
  /** Selection made by clicking in this chart: no need to zoom to it. */
  const clickedId = useRef<string>(undefined);
  /** Selection already handled by the zoom effect. */
  const shownSelectionId = useRef<string>(undefined);

  // Compute the layout whenever the data changes.
  useEffect(() => {
    let cancelled = false;
    computeFullTreeLayout(props.data).then(
      (result) => !cancelled && setLayout(result),
      (e: unknown) => !cancelled && setError(String(e)),
    );
    return () => {
      cancelled = true;
    };
  }, [props.data]);

  // Set up zoom and pan, and fit the whole tree on screen.
  useEffect(() => {
    const svg = svgRef.current;
    if (!layout || !svg) {
      return;
    }
    const zoomBehavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.02, 3])
      .on('zoom', (event) => {
        select(svg)
          .select('g.full-tree-root')
          .attr('transform', event.transform);
      });
    zoomRef.current = zoomBehavior;
    select(svg).call(zoomBehavior);

    const {width, height} = svg.getBoundingClientRect();
    const margin = 20;
    const scale = Math.min(
      (width - 2 * margin) / Math.max(layout.width, 1),
      (height - 2 * margin) / Math.max(layout.height, 1),
      1,
    );
    const transform = zoomIdentity
      .translate(
        (width - layout.width * scale) / 2,
        (height - layout.height * scale) / 2,
      )
      .scale(scale);
    select(svg).call(zoomBehavior.transform, transform);

    if (!firstRenderDone.current) {
      firstRenderDone.current = true;
      props.onFirstRender?.();
    }
    return () => {
      select(svg).on('.zoom', null);
    };
  }, [layout]);

  // Zoom to the person chosen in the search box.
  useEffect(() => {
    const svg = svgRef.current;
    const zoomBehavior = zoomRef.current;
    if (!layout || !svg || !zoomBehavior) {
      return;
    }
    // The whole tree stays on screen at first, and a person clicked here is
    // already visible: only a person chosen in the search box moves the view.
    const previousId = shownSelectionId.current;
    shownSelectionId.current = props.selection.id;
    if (
      previousId === undefined ||
      previousId === props.selection.id ||
      clickedId.current === props.selection.id
    ) {
      return;
    }
    const target = layout.persons.find((p) => p.id === props.selection.id);
    if (!target) {
      return;
    }
    const {width, height} = svg.getBoundingClientRect();
    const scale = 1;
    const transform = zoomIdentity
      .translate(
        width / 2 - (target.x + PERSON_WIDTH / 2) * scale,
        height / 2 - (target.y + PERSON_HEIGHT / 2) * scale,
      )
      .scale(scale);
    select(svg)
      .transition()
      .duration(600)
      .call(zoomBehavior.transform, transform);
  }, [layout, props.selection.id]);

  function onStyleChange(value: string) {
    const newStyle = value === 'donatso' ? 'donatso' : 'hourglass';
    setStyle(newStyle);
    try {
      localStorage.setItem(STYLE_STORAGE_KEY, newStyle);
    } catch {
      // Storage unavailable: the choice is only kept for this visit.
    }
  }

  function onPersonClick(id: string) {
    clickedId.current = id;
    props.onSelection({id, generation: 0});
  }

  if (error) {
    return <div className="full-tree-message">{error}</div>;
  }

  return (
    <div id="fullTreeContainer" data-testid="full-tree">
      <SegmentedControl
        className="full-tree-style"
        size="xs"
        value={style}
        onChange={onStyleChange}
        data={[
          {
            value: 'hourglass',
            label: intl.formatMessage({
              id: 'full_tree.style.hourglass',
              defaultMessage: 'Hourglass style',
            }),
          },
          {
            value: 'donatso',
            label: intl.formatMessage({
              id: 'full_tree.style.donatso',
              defaultMessage: 'Donatso style',
            }),
          },
        ]}
      />
      <svg ref={svgRef} className="full-tree-svg">
        <g className="full-tree-root">
          {layout?.edges.map((edge) => (
            <polyline
              key={edge.id}
              className="full-tree-link"
              points={edge.points.map((p) => `${p.x},${p.y}`).join(' ')}
            />
          ))}
          {layout?.families.map((fam) => (
            <circle
              key={fam.id}
              className="full-tree-family"
              cx={fam.x + FAMILY_SIZE / 2}
              cy={fam.y + FAMILY_SIZE / 2}
              r={FAMILY_SIZE / 2}
            />
          ))}
          {layout?.persons.map(({id, x, y, person}) => (
            <g
              key={id}
              className={`${personClass(person, style)}${
                id === props.selection.id ? ' selected' : ''
              }`}
              transform={`translate(${x},${y})`}
              onClick={() => onPersonClick(id)}
            >
              <title>
                {[person.firstName, person.lastName].filter(Boolean).join(' ')}
              </title>
              <rect width={PERSON_WIDTH} height={PERSON_HEIGHT} rx={6} />
              <text className="first-name" x={10} y={18}>
                {fit(person.firstName || '', 24)}
              </text>
              <text className="last-name" x={10} y={34}>
                {fit(person.lastName || '', 20)}
              </text>
              <text className="dates" x={10} y={48}>
                {lifeSpan(person)}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
