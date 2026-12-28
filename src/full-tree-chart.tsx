import {Loader, SegmentedControl} from '@mantine/core';
import {select} from 'd3-selection';
import 'd3-transition';
import {ZoomBehavior, ZoomTransform, zoom, zoomIdentity} from 'd3-zoom';
import {useEffect, useMemo, useRef, useState} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';
import {
  CoreTheme,
  NodePlugin,
  StyleScheme,
  ViewState,
  createCanvasTextMeasurer,
} from 'topola/core';
import {
  DateOrRange,
  ModelData,
  PersonRecord,
  createModelGraph,
} from 'topola/model';
import {ColorTarget} from 'topola/toolkit';
import {buildSchemes, lookTheme} from './chart/chart_wrapper';
import {createViewerDetailedPlugin} from './chart/explicit_content';
import {
  FAMILY_SIZE,
  FullTreeLayout,
  PERSON_HEIGHT,
  PERSON_WIDTH,
  computeFullTreeLayout,
} from './chart/full_tree_layout';
import {
  TOPOLA_CORE_THEME,
  TopolaFullTreeLayout,
  buildCoupleGraph,
  computeTopolaFullTreeLayout,
  linkClasses,
  nodeGenerations,
  schemeClasses,
} from './chart/full_tree_topola';
import {GenerationLabels} from './chart/generation_labels';
import {
  GenerationLabelPosition,
  drawGenerationLines,
  generationLabel,
  generationLinesCss,
  rowColor,
  sortRows,
} from './chart/generation_lines';
import {Box, cullTexts, oncePerFrame} from './chart/text_culling';
import {PRIVATE_ID_PREFIX} from './datasource/wikitree_api';
import {
  AllowedFont,
  ChartColors,
  DEFAULT_FONT_FAMILY,
  DateLabels,
  GenerationRows,
  Ids,
  Occupations,
  Reliability,
  Sex,
  Titles,
  ensureChartFontLoaded,
  getFontFamilyStack,
} from './sidepanel/config/config';
import {ChartLook, chartLookCss} from './theme/chart_look';
import {IndiInfo} from './util/gedcom_util';
import {SMALL_SCREEN_SCALE, isSmallScreen} from './util/small_screen';

/**
 * Look of the person boxes: `hourglass` uses Topola's own boxes like the
 * hourglass chart, `compact` small boxes with name and years, `donatso`
 * colored cards like the Donatso chart.
 */
export type FullTreeStyle = 'hourglass' | 'compact' | 'donatso';

const STYLE_STORAGE_KEY = 'fullTreeStyle';
const SCOPE_CLASS = 'full-tree-topola';
const SVG_NS = 'http://www.w3.org/2000/svg';

export interface FullTreeChartProps {
  data: ModelData;
  selection: IndiInfo;
  onSelection: (indiInfo: IndiInfo) => void;
  /** Called once after the initial chart render completes. */
  /** Changes when the whole tree should be shown on screen again. */
  fitRequest?: number;
  onFirstRender?: () => void;
  // Settings of the side panel, used by the hourglass look.
  colors?: ChartColors;
  look?: ChartLook;
  colorTarget?: ColorTarget;
  fontFamily?: AllowedFont;
  hideIds?: Ids;
  hideSex?: Sex;
  occupations?: Occupations;
  dateLabels?: DateLabels;
  reliability?: Reliability;
  titles?: Titles;
  generationRows?: GenerationRows;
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
    const stored = localStorage.getItem(STYLE_STORAGE_KEY);
    return stored === 'donatso' || stored === 'compact' ? stored : 'hourglass';
  } catch {
    return 'hourglass';
  }
}

/** Builds the stylesheet Topola would add to an hourglass chart. */
function topolaCss(
  plugin: NodePlugin<CoreTheme>,
  theme: CoreTheme,
  schemes: readonly StyleScheme[],
  look?: ChartLook,
): string {
  const scope = `.${SCOPE_CLASS}`;
  return [
    `${scope} text { font-family: ${theme.fontFamily}; }`,
    `${scope} .link { fill: none; stroke: ${theme.linkColor}; stroke-width: ${theme.linkStrokeWidth}px; }`,
    `${scope} .additional-marriage { stroke-dasharray: ${theme.additionalMarriageDash}; }`,
    `${scope} .person-region { cursor: pointer; }`,
    plugin.getCss?.(scope, theme, schemes) || '',
    ...schemes.map((s) => s.getCss?.(scope) || ''),
    look ? chartLookCss(scope, look) : '',
  ].join('\n');
}

/**
 * Shows every person of the file at once, laid out automatically with ELK.
 * Unlike the other charts it is not centered on one person: the selected
 * person is only highlighted and zoomed to.
 */
export function FullTreeChart(props: FullTreeChartProps) {
  const intl = useIntl();
  const [style, setStyle] = useState<FullTreeStyle>(readStoredStyle);
  const [simpleLayout, setSimpleLayout] = useState<FullTreeLayout>();
  const [topolaLayout, setTopolaLayout] = useState<TopolaFullTreeLayout>();
  const [error, setError] = useState<string>();
  const svgRef = useRef<SVGSVGElement>(null);
  const topolaRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown>>(undefined);
  const firstRenderDone = useRef(false);
  /** Selection made by clicking in this chart: no need to zoom to it. */
  const clickedId = useRef<string>(undefined);
  /** Selection already handled by the zoom effect. */
  const shownSelectionId = useRef<string>(undefined);

  const useTopola = style === 'hourglass';
  // Aligned generations, with the look of the hourglass chart only.
  const alignGenerations =
    useTopola &&
    (props.generationRows === GenerationRows.ALIGNED ||
      props.generationRows === GenerationRows.ALIGNED_LINES);
  const showGenerationLines =
    alignGenerations && props.generationRows === GenerationRows.ALIGNED_LINES;
  const font = props.fontFamily ?? DEFAULT_FONT_FAMILY;

  // Topola's node plug-in and theme, as in the hourglass chart.
  const topola = useMemo(() => {
    const plugin = createViewerDetailedPlugin({
      inWords: props.dateLabels !== DateLabels.SYMBOLS,
      model: props.data,
      locale: intl.locale,
      hideId: (person: PersonRecord) =>
        props.hideIds === Ids.HIDE ||
        Boolean(person.hideId) ||
        person.id.startsWith(PRIVATE_ID_PREFIX),
      hideSex: props.hideSex === Sex.HIDE,
      showOccupations: props.occupations === Occupations.SHOW,
      showTitles: props.titles === Titles.SHOW,
    }) as unknown as NodePlugin<CoreTheme>;
    const theme = {
      ...TOPOLA_CORE_THEME,
      ...plugin.defaultTheme,
      fontFamily: getFontFamilyStack(font),
      colorTarget: props.colorTarget ?? 'background',
      generationSpacing: 34,
    } as CoreTheme;
    return {plugin, theme};
  }, [
    props.data,
    intl.locale,
    props.hideIds,
    props.hideSex,
    props.occupations,
    props.titles,
    props.dateLabels,
    props.colorTarget,
    font,
  ]);
  const schemes = useMemo(
    () =>
      buildSchemes(
        props.colors,
        createModelGraph(props.data),
        props.look,
        props.reliability,
      ),
    [props.colors, props.data, props.look, props.reliability],
  );
  // Colours only change the stylesheet, not the layout.
  const cssTheme = useMemo(
    () => ({...topola.theme, ...lookTheme(props.look)}) as CoreTheme,
    [topola.theme, props.look],
  );

  // Compute the layout of the chosen look.
  // Placing a big tree takes a few seconds the first time: say so.
  const [computing, setComputing] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setComputing(true);
    const fail = (e: unknown) => !cancelled && setError(String(e));
    const done = () => !cancelled && setComputing(false);
    if (useTopola) {
      ensureChartFontLoaded(font)
        .catch(() => undefined)
        .then(() =>
          computeTopolaFullTreeLayout(
            props.data,
            topola.plugin,
            topola.theme,
            createCanvasTextMeasurer(document),
            {alignGenerations},
          ),
        )
        .then((result) => !cancelled && setTopolaLayout(result), fail)
        .finally(done);
    } else {
      computeFullTreeLayout(props.data)
        .then((result) => !cancelled && setSimpleLayout(result), fail)
        .finally(done);
    }
    return () => {
      cancelled = true;
    };
  }, [props.data, useTopola, topola, font, alignGenerations]);

  const layoutSize = useTopola
    ? topolaLayout && {
        width: topolaLayout.width,
        height: topolaLayout.height,
        minX: 0,
      }
    : simpleLayout && {
        width: simpleLayout.width,
        height: simpleLayout.height,
        minX: 0,
      };

  function personBox(id: string): Box | undefined {
    if (useTopola) {
      const node = topolaLayout?.nodes.find(
        (n) => n.indiId === id || n.spouseId === id,
      );
      if (!node) {
        return undefined;
      }
      const region = node.regions.find(
        (r) => r.kind === 'person' && r.id === id,
      );
      const box = region || node.bounds;
      return {
        x: node.x + box.x,
        y: node.y + box.y,
        width: box.width,
        height: box.height,
      };
    }
    const p = simpleLayout?.persons.find((p) => p.id === id);
    return p && {x: p.x, y: p.y, width: PERSON_WIDTH, height: PERSON_HEIGHT};
  }

  // Names of the generations, kept on the left of the screen.
  const [labels, setLabels] = useState<GenerationLabelPosition[]>([]);
  const labelRowsRef = useRef<{middle: number; text: string; color: string}[]>(
    [],
  );
  const transformRef = useRef<ZoomTransform | undefined>(undefined);
  const labelFrame = useRef(0);
  function placeLabels() {
    cancelAnimationFrame(labelFrame.current);
    labelFrame.current = requestAnimationFrame(() => {
      const t = transformRef.current;
      const rows = t ? labelRowsRef.current : [];
      // No names to move: no need to draw the chart again.
      setLabels((old) =>
        !rows.length && !old.length
          ? old
          : rows.map((row) => ({
              y: (t as ZoomTransform).applyY(row.middle),
              text: row.text,
              color: row.color,
            })),
      );
    });
  }

  // Only the texts on screen are drawn: a big tree moves smoothly.
  const cullBoxes = useRef<[Element, Box][]>([]);
  function cull() {
    const svg = svgRef.current;
    const t = transformRef.current;
    if (!svg || !t) {
      return;
    }
    cullTexts(
      svg,
      cullBoxes.current,
      {
        x: -t.x / t.k,
        y: -t.y / t.k,
        width: svg.clientWidth / t.k,
        height: svg.clientHeight / t.k,
      },
      t.k,
    );
  }
  const scheduleCull = useRef(oncePerFrame(() => cull())).current;

  // Set up zoom and pan, and fit the whole tree on screen.
  useEffect(() => {
    const svg = svgRef.current;
    if (!layoutSize || !svg) {
      return;
    }
    const zoomBehavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.02, 3])
      .on('zoom', (event) => {
        select(svg)
          .select('g.full-tree-root')
          .attr('transform', event.transform);
        transformRef.current = event.transform;
        placeLabels();
        scheduleCull();
      });
    zoomRef.current = zoomBehavior;
    select(svg).call(zoomBehavior);
    // On a phone the whole tree would be a thin unreadable strip: start on
    // the selected person instead ("See the whole tree" shows it all).
    const start = isSmallScreen() && personBox(props.selection.id);
    select(svg).call(
      zoomBehavior.transform,
      start ? personTransform(svg, start) : fitTransform(svg, layoutSize),
    );

    if (!firstRenderDone.current) {
      firstRenderDone.current = true;
      props.onFirstRender?.();
    }
    return () => {
      select(svg).on('.zoom', null);
    };
  }, [layoutSize?.width, layoutSize?.height, layoutSize?.minX]);

  // When the chart area changes size, e.g. when a phone is turned or the side
  // panel is opened, what was in the middle of the screen stays there.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) {
      return;
    }
    let {clientWidth: width, clientHeight: height} = svg;
    const observer = new ResizeObserver(() => {
      const dx = (svg.clientWidth - width) / 2;
      const dy = (svg.clientHeight - height) / 2;
      width = svg.clientWidth;
      height = svg.clientHeight;
      const t = transformRef.current;
      if (t && zoomRef.current && (dx || dy)) {
        select(svg).call(
          zoomRef.current.transform,
          zoomIdentity.translate(t.x + dx, t.y + dy).scale(t.k),
        );
      }
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [!layoutSize]);

  // "Whole tree" button: back to the view of the whole tree.
  useEffect(() => {
    const svg = svgRef.current;
    const zoomBehavior = zoomRef.current;
    if (!props.fitRequest || !layoutSize || !svg || !zoomBehavior) {
      return;
    }
    select(svg)
      .transition()
      .duration(600)
      .call(zoomBehavior.transform, fitTransform(svg, layoutSize));
  }, [props.fitRequest]);

  // Zoom to the person chosen in the search box.
  useEffect(() => {
    const svg = svgRef.current;
    const zoomBehavior = zoomRef.current;
    if (!layoutSize || !svg || !zoomBehavior) {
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
    const target = personBox(props.selection.id);
    if (!target) {
      return;
    }
    select(svg)
      .transition()
      .duration(600)
      .call(zoomBehavior.transform, personTransform(svg, target));
  }, [layoutSize?.width, layoutSize?.height, props.selection.id]);

  // Draw Topola's boxes. They are drawn by Topola's own plug-in, so they look
  // exactly like the ones of the hourglass chart.
  useEffect(() => {
    const root = topolaRef.current;
    if (!root || !useTopola || !topolaLayout) {
      return;
    }
    while (root.firstChild) {
      root.removeChild(root.firstChild);
    }
    const doc = root.ownerDocument;
    const styleEl = doc.createElementNS(SVG_NS, 'style');
    styleEl.textContent = topolaCss(
      topola.plugin,
      cssTheme,
      schemes,
      props.look,
    );
    root.appendChild(styleEl);

    if (showGenerationLines && topolaLayout.rows && topolaLayout.generations) {
      styleEl.textContent += generationLinesCss(`.${SCOPE_CLASS}`);
      const linesGroup = doc.createElementNS(SVG_NS, 'g');
      root.appendChild(linesGroup);
      // Named from the selected person's point of view.
      const home = buildCoupleGraph(props.data).home.get(props.selection.id);
      const base = topolaLayout.generations.get(home?.nodeId || '') ?? 0;
      const indi = props.data.indis.find((i) => i.id === props.selection.id);
      const name = indi?.firstName?.split(' ')[0];
      drawGenerationLines(linesGroup, topolaLayout.rows, 0, topolaLayout.width);
      labelRowsRef.current = sortRows(topolaLayout.rows).map((row, i) => ({
        middle: (row.top + row.bottom) / 2,
        text: generationLabel(row.generation - base, intl, name),
        color: rowColor(i),
      }));
    } else {
      labelRowsRef.current = [];
    }
    placeLabels();

    const viewState: ViewState = {startIndi: props.selection.id};
    for (const link of topolaLayout.links) {
      const line = doc.createElementNS(SVG_NS, 'polyline');
      // Like the hourglass chart: a dashed line for an uncertain filiation
      // (QUAY of the sources) or for a second marriage.
      const classes = ['link'];
      if (link.kind === 'additionalMarriage') {
        classes.push('additional-marriage');
      } else {
        classes.push(...linkClasses(schemes, link.childIndiId, viewState));
      }
      line.setAttribute('class', classes.join(' '));
      line.setAttribute(
        'points',
        link.points.map((p) => `${p.x},${p.y}`).join(' '),
      );
      root.appendChild(line);
    }

    const generations = nodeGenerations(
      props.data,
      buildCoupleGraph(props.data),
      props.selection.id,
    );
    const boxes: [Element, Box][] = [];
    for (const node of topolaLayout.nodes) {
      const group = doc.createElementNS(SVG_NS, 'g');
      group.setAttribute('transform', `translate(${node.x}, ${node.y})`);
      root.appendChild(group);
      boxes.push([
        group,
        {
          x: node.x + node.bounds.x,
          y: node.y + node.bounds.y,
          width: node.bounds.width,
          height: node.bounds.height,
        },
      ]);
      const generation = generations.get(node.id) ?? 0;
      const mark = (
        kind: 'person' | 'family',
        element: SVGElement,
        id: string,
      ) => {
        element.classList.add(`${kind}-region`);
        for (const token of schemeClasses(
          schemes,
          kind,
          id,
          node.id,
          generation,
          viewState,
        )) {
          element.classList.add(token);
        }
        if (kind === 'person') {
          if (id === props.selection.id) {
            element.classList.add('full-tree-selected');
          }
          element.addEventListener('click', () => onPersonClick(id));
        }
      };
      topola.plugin.drawNode(
        group,
        {...node, generation},
        {
          direction: 'down',
          theme: cssTheme,
          instanceId: 'fulltree',
          helpers: {
            move: (element, attributes) => {
              for (const [key, value] of Object.entries(attributes)) {
                element.setAttribute(key, String(value));
              }
            },
            appear: () => undefined,
            disappear: (element) => element.remove(),
            markPerson: (element, id) => mark('person', element, id),
            markFamily: (element, id) => mark('family', element, id),
          },
        },
      );
    }
    cullBoxes.current = boxes;
    // Before the first drawing: the hidden texts cost nothing.
    cull();
  }, [
    topolaLayout,
    useTopola,
    topola,
    cssTheme,
    schemes,
    props.look,
    props.selection.id,
    showGenerationLines,
  ]);

  // The boxes of the Compact and Donatso styles, drawn by React.
  useEffect(() => {
    const svg = svgRef.current;
    if (useTopola || !svg || !simpleLayout) {
      return;
    }
    const elements = svg.querySelectorAll('g.full-tree-person');
    cullBoxes.current = simpleLayout.persons.flatMap(({x, y}, i) =>
      elements[i]
        ? [
            [
              elements[i],
              {x, y, width: PERSON_WIDTH, height: PERSON_HEIGHT},
            ] as [Element, Box],
          ]
        : [],
    );
    cull();
  }, [useTopola, simpleLayout]);

  function onStyleChange(value: string) {
    const newStyle: FullTreeStyle =
      value === 'donatso' || value === 'compact' ? value : 'hourglass';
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
      {useTopola && <GenerationLabels labels={labels} />}
      {computing && (
        <div className="full-tree-computing">
          <Loader size="sm" />
          <FormattedMessage
            id="full_tree.computing"
            defaultMessage="Placing the tree…"
          />
        </div>
      )}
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
              defaultMessage: 'Hourglass',
            }),
          },
          {
            value: 'compact',
            label: intl.formatMessage({
              id: 'full_tree.style.compact',
              defaultMessage: 'Compact',
            }),
          },
          {
            value: 'donatso',
            label: intl.formatMessage({
              id: 'full_tree.style.donatso',
              defaultMessage: 'Donatso',
            }),
          },
        ]}
      />
      <svg ref={svgRef} className="full-tree-svg">
        <g className="full-tree-root">
          {useTopola ? (
            <g ref={topolaRef} className={SCOPE_CLASS} />
          ) : (
            <>
              {simpleLayout?.edges.map((edge) => (
                <polyline
                  key={edge.id}
                  className="full-tree-link"
                  points={edge.points.map((p) => `${p.x},${p.y}`).join(' ')}
                />
              ))}
              {simpleLayout?.families.map((fam) => (
                <circle
                  key={fam.id}
                  className="full-tree-family"
                  cx={fam.x + FAMILY_SIZE / 2}
                  cy={fam.y + FAMILY_SIZE / 2}
                  r={FAMILY_SIZE / 2}
                />
              ))}
              {simpleLayout?.persons.map(({id, x, y, person}) => (
                <g
                  key={id}
                  className={`${personClass(person, style)}${
                    id === props.selection.id ? ' selected' : ''
                  }`}
                  transform={`translate(${x},${y})`}
                  onClick={() => onPersonClick(id)}
                >
                  <title>
                    {[person.firstName, person.lastName]
                      .filter(Boolean)
                      .join(' ')}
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
            </>
          )}
        </g>
      </svg>
    </div>
  );
}

/** The view of the whole tree, centered, at most at its real size. */
/** The view centered on a person's box, zoomed out a little on a phone. */
function personTransform(svg: SVGSVGElement, target: Box) {
  const {width, height} = svg.getBoundingClientRect();
  const scale = isSmallScreen() ? SMALL_SCREEN_SCALE : 1;
  return zoomIdentity
    .translate(
      width / 2 - (target.x + target.width / 2) * scale,
      height / 2 - (target.y + target.height / 2) * scale,
    )
    .scale(scale);
}

function fitTransform(
  svg: SVGSVGElement,
  size: {width: number; height: number; minX: number},
) {
  const {width, height} = svg.getBoundingClientRect();
  const margin = 20;
  const scale = Math.min(
    (width - 2 * margin) / Math.max(size.width, 1),
    (height - 2 * margin) / Math.max(size.height, 1),
    1,
  );
  return zoomIdentity
    .translate(
      (width - size.width * scale) / 2 - size.minX * scale,
      (height - size.height * scale) / 2,
    )
    .scale(scale);
}
