import {min} from 'd3-array';
import {interpolateNumber} from 'd3-interpolate';
import {BaseType, select, Selection} from 'd3-selection';
import 'd3-transition';
import {
  D3ZoomEvent,
  zoom,
  ZoomBehavior,
  ZoomedElementBaseType,
  zoomIdentity,
  ZoomTransform,
  zoomTransform,
} from 'd3-zoom';
import {IntlShape} from 'react-intl';
import {
  ANIMATION_FADE_MS,
  ANIMATION_MOVE_MS,
  ChartConfig,
  ClickInfo,
  createChart,
  createDefaultLinkLayer,
  ExpanderKey,
  Layer,
  LayoutNode,
  LayoutResult,
  Slot,
  StyleScheme,
  Chart as TopolaChart,
  ViewState,
} from 'topola/core';
import {
  createModelGraph,
  ModelData,
  ModelGraph,
  PersonRecord,
} from 'topola/model';
import {
  createFancyConfig,
  DEFAULT_FANCY_THEME,
  FancyTheme,
  generationScheme,
  quayScheme,
  sexScheme,
} from 'topola/presets';
import {TextBoxTheme} from 'topola/toolkit';
import {PRIVATE_ID_PREFIX} from '../datasource/wikitree_api';
import {
  AllowedFont,
  ChartColors,
  DateLabels,
  DEFAULT_FONT_FAMILY,
  ensureChartFontLoaded,
  GenerationRows,
  getFontFamilyStack,
  Ids,
  Occupations,
  Reliability,
  RepeatedBranches,
  Sex,
  Titles,
} from '../sidepanel/config/config';
import {ChartLook, chartLookCss} from '../theme/chart_look';
import {isSmallScreen, SMALL_SCREEN_SCALE} from '../util/small_screen';
import {ChartProps, ChartType} from './chart_types';
import {createViewerDetailedPlugin} from './explicit_content';
import {
  drawGenerationLines,
  generationLabel,
  GenerationLabelPosition,
  generationLinesCss,
  Row,
  rowColor,
  sortRows,
} from './generation_lines';
import {
  planRepeatedBranches,
  RepeatedBranch,
  RepeatedBranchesPlan,
} from './repeated_branches';
import {repeatedBranchesLayer} from './repeated_layer';
import {Box, cullTexts, oncePerFrame} from './text_culling';
import {createTransitConfig, TransitLabels, TransitTheme} from './transit_look';

/** How much to zoom when using the +/- buttons. */
const ZOOM_FACTOR = 1.3;

type ViewerChartTheme = TextBoxTheme & FancyTheme & TransitTheme;

/** Returns whether the regular and bold faces of `font` are already loaded. */
function isChartFontLoaded(font: AllowedFont): boolean {
  if (typeof document === 'undefined' || !document.fonts?.check) {
    return true;
  }
  const quoted = font.includes(' ') ? `"${font}"` : font;
  return (
    document.fonts.check(`400 12px ${quoted}`) &&
    document.fonts.check(`700 12px ${quoted}`)
  );
}

/**
 * A node whose expander position on screen should be kept after the next
 * layout, given by its position in the scrollable container.
 */
interface ScrollAnchor {
  nodeId: string;
  slot: Slot;
  x: number;
  y: number;
  /** Set when the click expanded a branch. */
  revealed?: Slot;
}

/** The rows of the generations of a Topola layout (generation 0: the root). */
function layoutRows(nodes: readonly LayoutNode[]): Row[] {
  const rows = new Map<number, Row>();
  for (const node of nodes) {
    const top = node.y + node.bounds.y;
    const bottom = top + node.bounds.height;
    const row = rows.get(node.generation);
    rows.set(node.generation, {
      generation: node.generation,
      top: Math.min(row?.top ?? top, top),
      bottom: Math.max(row?.bottom ?? bottom, bottom),
    });
  }
  return [...rows.values()];
}

/**
 * Layer behind the boxes: a coloured dashed line between the generations
 * and their names on the left.
 */
function generationLinesLayer(): Layer<ViewerChartTheme> {
  const left = (nodes: readonly LayoutNode[]) =>
    Math.min(...nodes.map((n) => n.x + n.bounds.x));
  const right = (nodes: readonly LayoutNode[]) =>
    Math.max(...nodes.map((n) => n.x + n.bounds.x + n.bounds.width));
  return {
    id: 'generation-lines',
    slot: 'back',
    getCss: (scope) => generationLinesCss(scope),
    render: (ctx) => {
      const nodes = ctx.layout.nodes;
      if (!nodes.length) {
        return;
      }
      drawGenerationLines(
        ctx.group,
        layoutRows(nodes),
        left(nodes),
        right(nodes),
      );
    },
  };
}

/** Converts a layout coordinate into the scrollable container's coordinates. */
function toContainerPoint(
  layout: LayoutResult,
  offsetX: number,
  offsetY: number,
  scale: number,
  x: number,
  y: number,
): [number, number] {
  return [
    offsetX + (layout.origin[0] + x) * scale,
    offsetY + (layout.origin[1] + y) * scale,
  ];
}

/** Returns the nodes of the branch shown again under or above a node. */
function getRevealedNodes(
  layout: LayoutResult,
  nodeId: string,
  revealed: Slot,
): LayoutNode[] {
  const revealedIds = new Set<string>();
  for (const link of layout.links) {
    if (link.kind !== 'parentChild') {
      continue;
    }
    if (revealed === 'children') {
      if (link.fromNodeId === nodeId && link.fromSlot === 'children') {
        revealedIds.add(link.toNodeId);
      }
    } else if (link.toNodeId === nodeId && link.toSlot === revealed) {
      revealedIds.add(link.fromNodeId);
    }
  }
  return layout.nodes.filter((node) => revealedIds.has(node.id));
}

function transitLabels(intl: IntlShape): TransitLabels {
  return {
    title: intl.formatMessage({
      id: 'transit.title',
      defaultMessage: 'Family transit map',
    }),
    zone: (relativeGeneration) =>
      intl.formatMessage(
        {id: 'transit.zone', defaultMessage: 'Zone {zone}'},
        {
          zone:
            relativeGeneration > 0
              ? `+${relativeGeneration}`
              : String(relativeGeneration).replace('-', '\u2212'),
        },
      ),
    person: intl.formatMessage({
      id: 'transit.person',
      defaultMessage: 'Person',
    }),
    marriage: intl.formatMessage({
      id: 'transit.marriage',
      defaultMessage: 'Marriage',
    }),
    otherMarriage: intl.formatMessage({
      id: 'transit.other_marriage',
      defaultMessage: 'Another marriage of the same person',
    }),
  };
}

/**
 * Called when the view is dragged with the mouse.
 *
 * @param size the size of the chart
 */
function zoomed(
  size: [number, number],
  event: D3ZoomEvent<ZoomedElementBaseType, unknown>,
) {
  const parent = select('#svgContainer').node() as Element;

  const scale = event.transform.k;
  const [marginX, marginY] = viewMargin(parent);
  // Only what changed: setting the size again, even to the same value, makes
  // the browser lay out the whole chart again, which is slow for big trees.
  const svg = document.getElementById('chartSvg');
  const chart = document.getElementById('chart');
  if (svg) {
    setAttribute(svg, 'width', String(size[0] * scale));
    setAttribute(svg, 'height', String(size[1] * scale));
    const margin = `${marginY}px ${marginX}px`;
    if (svg.style.margin !== margin) {
      svg.style.margin = margin;
    }
  }
  if (chart) {
    setAttribute(chart, 'transform', `scale(${scale})`);
  }

  parent.scrollLeft = marginX - event.transform.x;
  parent.scrollTop = marginY - event.transform.y;
}

function setAttribute(element: Element, name: string, value: string) {
  if (element.getAttribute(name) !== value) {
    element.setAttribute(name, value);
  }
}

/**
 * Room around the chart, in pixels: half the screen on each side, so that
 * every part of the chart, even a corner, can be dragged to the middle of
 * the screen, as in the full tree.
 */
function viewMargin(parent: Element): [number, number] {
  return [parent.clientWidth / 2, parent.clientHeight / 2];
}

/**
 * Keeps the chart within reach while dragging: at least one point of it
 * stays at the middle of the screen or beyond.
 */
function constrainToMargin(size: [number, number]) {
  return (transform: ZoomTransform): ZoomTransform => {
    const parent = select('#svgContainer').node() as Element | null;
    if (!parent) {
      return transform;
    }
    const [marginX, marginY] = viewMargin(parent);
    const k = transform.k;
    const x = Math.min(marginX, Math.max(marginX - size[0] * k, transform.x));
    const y = Math.min(marginY, Math.max(marginY - size[1] * k, transform.y));
    return x === transform.x && y === transform.y
      ? transform
      : zoomIdentity.translate(x, y).scale(k);
  };
}

/** Whether the margin around the chart fits the size of the chart area. */
function isMarginUpToDate(parent: Element, svg: SVGSVGElement): boolean {
  const [marginX, marginY] = viewMargin(parent);
  return (
    Math.abs(parseFloat(svg.style.marginLeft) - marginX) < 0.1 &&
    Math.abs(parseFloat(svg.style.marginTop) - marginY) < 0.1
  );
}

/**
 * Called when the chart area changes size, e.g. when a phone is turned or the
 * side panel is opened: what was in the middle of the screen stays there.
 */
export function keepMiddleOnResize() {
  const parent = document.getElementById('svgContainer');
  const svg = document.querySelector<SVGSVGElement>('#chartSvg');
  // Without a margin, the chart is not drawn yet.
  if (!parent || !svg?.style.margin || isMarginUpToDate(parent, svg)) {
    return;
  }
  // The old margin is half the old size. The position comes from the zoom, as
  // the browser may already have changed the scroll to fit the new size.
  const transform = zoomTransform(parent);
  const middleX = parseFloat(svg.style.marginLeft) - transform.x;
  const middleY = parseFloat(svg.style.marginTop) - transform.y;
  const [marginX, marginY] = viewMargin(parent);
  svg.style.margin = `${marginY}px ${marginX}px`;
  parent.scrollLeft = middleX;
  parent.scrollTop = middleY;
  scrolled();
}

/** Called when the scrollbars are used. */
function scrolled() {
  const parent = select('#svgContainer').node() as Element;
  const svg = document.querySelector<SVGSVGElement>('#chartSvg');
  if (svg && !isMarginUpToDate(parent, svg)) {
    // Not a move of the user: see keepMiddleOnResize().
    return;
  }
  // The middle of the screen, in the chart: the margin around the chart is
  // half the screen.
  const x = parent.scrollLeft;
  const y = parent.scrollTop;
  const scale = zoomTransform(parent).k;
  select(parent).call(zoom().translateTo, x / scale, y / scale);
}

/** Returns the element's usable width and height by subtracting the assumed scrollbar size. */
function getScrollbarAwareSize(
  element: Element,
  scrollbarSize = 20,
): [number, number] {
  const htmlElement = element as HTMLElement;
  return [
    htmlElement.clientWidth - scrollbarSize,
    htmlElement.clientHeight - scrollbarSize,
  ];
}

/**
 * Calculates the allowed zoom scale range.
 * Lets the chart be zoomed out to at least a quarter of its size, or to the
 * whole chart on screen if that is smaller, and zoomed in up to 3 times.
 */
function calculateScaleExtent(
  parent: Element,
  scale: number,
  layout: Pick<LayoutResult, 'size'>,
): [number, number] {
  const [availWidth, availHeight] = getScrollbarAwareSize(parent);

  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  const zoomOutFactor = min([
    1,
    scale,
    availWidth / layout.size[0],
    availHeight / layout.size[1],
  ])!;

  // Zooming out further than the whole chart is allowed, as in the full tree.
  return [Math.max(0.02, Math.min(0.25, zoomOutFactor)), 3];
}

export function buildSchemes(
  colors: ChartColors | undefined,
  graph: ModelGraph,
  look?: ChartLook,
  reliability?: Reliability,
): StyleScheme[] {
  // Dashes and faded boxes of the data with a low QUAY.
  const quay = reliability === Reliability.HIDE ? [] : [quayScheme(graph)];
  switch (colors) {
    case ChartColors.NO_COLOR:
      return quay;
    case ChartColors.COLOR_BY_SEX:
      return [sexScheme(graph, look?.sexPalette), ...quay];
    case ChartColors.COLOR_BY_GENERATION:
    default:
      return [generationScheme(look?.generationPalette), ...quay];
  }
}

/** Theme fields of Topola's boxes and links for the current look. */
export function lookTheme(look: ChartLook | undefined) {
  if (!look) {
    return {};
  }
  return {
    boxFill: look.boxFill,
    boxStroke: look.boxStroke,
    textColor: look.textColor,
    underlayFill: look.background,
    linkColor: look.linkColor,
  };
}

export class ChartWrapper {
  private chart?: TopolaChart<ViewerChartTheme>;
  /** The d3 zoom behavior object. */
  private zoomBehavior?: ZoomBehavior<Element, unknown>;
  private graph?: ModelGraph;
  private lastData?: ModelData;
  private lastChartType?: ChartType;
  private lastStartIndi?: string;
  private lastRepeatedBranches?: RepeatedBranches;
  private latestProps?: ChartProps;
  private lastLayout?: LayoutResult;
  private collapsed = new Set<ExpanderKey>();
  /** The branches drawn only once, if the setting asks for it. */
  private repeatedPlan?: RepeatedBranchesPlan;
  /** Buttons used while the repeated branches are drawn only once. */
  private toggled = new Set<string>();
  /** Whether the next layout should scroll the start person into view. */
  private resetPositionOnLayout = false;
  /**
   * Keeps centering the start person when the initial layout ran before the
   * chart's web font finished loading and Topola remeasures once it arrives.
   */
  private recenterOnFontLoad = false;
  /** Node to keep in place after the next expander layout. */
  private scrollAnchor?: ScrollAnchor;

  /** Hides the texts off screen (see text_culling). */
  private readonly scheduleCull = oncePerFrame(() => this.cull());

  private cull() {
    const layout = this.lastLayout;
    const parent = document.getElementById('svgContainer');
    const svg = document.getElementById('chartSvg');
    if (!layout || !parent || !svg) {
      return;
    }
    const scale = zoomTransform(parent).k;
    const [offsetX, offsetY] = viewMargin(parent);
    const elements = new Map<string, Element>();
    svg
      .querySelectorAll('g.node[data-node-id]')
      .forEach((element) =>
        elements.set(element.getAttribute('data-node-id') || '', element),
      );
    const boxes: [Element, Box][] = [];
    for (const node of layout.nodes) {
      const element = elements.get(node.id);
      if (element) {
        boxes.push([
          element,
          {
            x: node.x + node.bounds.x,
            y: node.y + node.bounds.y,
            width: node.bounds.width,
            height: node.bounds.height,
          },
        ]);
      }
    }
    cullTexts(
      svg,
      boxes,
      {
        x: (parent.scrollLeft - offsetX) / scale - layout.origin[0],
        y: (parent.scrollTop - offsetY) / scale - layout.origin[1],
        width: parent.clientWidth / scale,
        height: parent.clientHeight / scale,
      },
      scale,
    );
  }

  /**
   * Keeps the viewport in step with the chart. The chart reports every layout
   * here, also the ones it starts itself, e.g. when its font has loaded.
   */
  private readonly handleLayout = (
    layout: LayoutResult,
    info: {animated: boolean},
  ) => {
    this.lastLayout = layout;
    const anchor = this.scrollAnchor;
    this.scrollAnchor = undefined;
    const activeFont = this.latestProps?.fontFamily ?? DEFAULT_FONT_FAMILY;
    const resetPosition =
      this.resetPositionOnLayout || (!anchor && this.recenterOnFontLoad);
    this.syncViewport(layout, {
      animate: info.animated,
      resetPosition,
      anchor,
    });
    this.resetPositionOnLayout = false;
    if (this.recenterOnFontLoad && isChartFontLoaded(activeFont)) {
      this.recenterOnFontLoad = false;
    }
  };

  /** Whether the repeated branches are drawn only once. */
  private drawsBranchesOnce(props: ChartProps): boolean {
    return (
      props.repeatedBranches === RepeatedBranches.ONCE &&
      (props.chartType === ChartType.Hourglass ||
        props.chartType === ChartType.Relatives)
    );
  }

  private viewState(props: ChartProps): ViewState {
    this.repeatedPlan =
      this.graph && this.drawsBranchesOnce(props)
        ? planRepeatedBranches(this.graph, {
            startIndi: props.selection.id,
            maxUp: props.generationsUp,
            maxDown: props.generationsDown,
            toggled: this.toggled,
            relatives: props.chartType === ChartType.Relatives,
          })
        : undefined;
    return {
      startIndi: props.selection.id,
      baseGeneration: props.selection.generation,
      // In the chart of the relatives, the other branches have buttons that
      // the plan does not know.
      collapsed: new Set([
        ...this.collapsed,
        ...(this.repeatedPlan?.collapsed ?? []),
      ]),
    };
  }

  /**
   * Where the names of the generations go on screen, from the top of the
   * chart area, when their boundaries are shown.
   */
  generationLabels(intl: IntlShape): GenerationLabelPosition[] {
    const props = this.latestProps;
    const layout = this.lastLayout;
    const parent = select('#svgContainer').node() as Element | null;
    if (
      !props ||
      !layout ||
      !parent ||
      props.generationRows !== GenerationRows.ALIGNED_LINES ||
      (props.chartType !== ChartType.Hourglass &&
        props.chartType !== ChartType.Relatives)
    ) {
      return [];
    }
    const scale = zoomTransform(parent).k;
    const [offsetX, offsetY] = viewMargin(parent);
    const name = props.data.indis
      .find((i) => i.id === props.selection.id)
      ?.firstName?.split(' ')[0];
    return sortRows(layoutRows(layout.nodes)).map((row, i) => {
      const [, y] = toContainerPoint(
        layout,
        offsetX,
        offsetY,
        scale,
        0,
        (row.top + row.bottom) / 2,
      );
      return {
        y: y - parent.scrollTop,
        text: generationLabel(row.generation, intl, name),
        color: rowColor(i),
      };
    });
  }

  zoom(factor: number) {
    this.recenterOnFontLoad = false;
    const parent = select('#svgContainer') as Selection<
      Element,
      unknown,
      BaseType,
      unknown
    >;
    this.zoomBehavior?.scaleBy(parent, factor);
  }

  dispose() {
    this.chart?.dispose();
    this.chart = undefined;
  }

  /** Expands all the collapsed branches, from the next render. */
  expandAll() {
    this.collapsed.clear();
    this.toggled.clear();
  }

  private captureScrollAnchor(
    nodeId: string,
    slot: Slot,
    expanding: boolean,
  ): ScrollAnchor | undefined {
    const layout = this.lastLayout;
    const parent = select('#svgContainer').node() as Element | null;
    if (!layout || !parent) {
      return undefined;
    }
    const node = layout.nodes.find((n) => n.id === nodeId);
    if (!node) {
      return undefined;
    }
    const scale = zoomTransform(parent).k;
    const [offsetX, offsetY] = viewMargin(parent);
    const anchorOffset = node.expanderAnchors[slot];
    const [x, y] = toContainerPoint(
      layout,
      offsetX,
      offsetY,
      scale,
      node.x + anchorOffset.x,
      node.y + anchorOffset.y,
    );
    return {
      nodeId,
      slot,
      x,
      y,
      revealed: expanding ? slot : undefined,
    };
  }

  private handlePersonClick = (info: ClickInfo) => {
    const props = this.latestProps;
    if (!props) {
      return;
    }
    const selection = {id: info.id, generation: info.generation};
    if (info.modifiers.shiftKey) {
      // Shift+click updates the details tab without changing the root selection in the chart.
      props.onDetailSelection(selection);
    } else {
      props.onSelection(selection);
    }
  };

  private handleExpanderClick = ({
    nodeId,
    slot,
  }: {
    nodeId: string;
    slot: Slot;
  }) => {
    if (!this.chart || !this.latestProps) {
      return;
    }
    const key: ExpanderKey = `${nodeId}:${slot}`;
    const stableKey = this.repeatedPlan?.stableKeys.get(key);
    const expanding =
      this.collapsed.has(key) || !!this.repeatedPlan?.collapsed.has(key);
    if (stableKey !== undefined) {
      if (!this.toggled.delete(stableKey)) {
        this.toggled.add(stableKey);
      }
    } else if (expanding) {
      this.collapsed.delete(key);
    } else {
      this.collapsed.add(key);
    }
    this.recenterOnFontLoad = false;
    this.scrollAnchor = this.captureScrollAnchor(nodeId, slot, expanding);
    const shouldAnimate =
      !this.latestProps.freezeAnimation &&
      this.latestProps.chartType !== ChartType.Fancy;
    this.chart.patchConfig({animate: shouldAnimate});
    this.chart.update(this.viewState(this.latestProps));
  };

  /**
   * Goes to the place where a repeated branch is drawn. If that place is
   * folded away, the branch is opened here instead.
   */
  private showRepeatedBranch = ({nodeId, slot, targetId}: RepeatedBranch) => {
    const layout = this.lastLayout;
    const target = layout?.nodes.find((node) => node.id === targetId);
    const parent = document.getElementById('svgContainer');
    if (!layout || !target || !parent) {
      this.handleExpanderClick({nodeId, slot});
      return;
    }
    this.recenterOnFontLoad = false;
    const {x, y, width, height} = target.bounds;
    // Around the chart, the margin is half the screen: scrolling to a point of
    // the chart puts it in the middle. A transition of the zoom would be
    // stopped by the scrolling that it causes.
    const {k} = zoomTransform(parent);
    const left = interpolateNumber(
      parent.scrollLeft,
      (layout.origin[0] + target.x + x + width / 2) * k,
    );
    const top = interpolateNumber(
      parent.scrollTop,
      (layout.origin[1] + target.y + y + height / 2) * k,
    );
    select('#chartSvg')
      .transition('repeated-branch')
      .duration(600)
      .tween('scroll', () => (t: number) => {
        parent.scrollLeft = left(t);
        parent.scrollTop = top(t);
      });
    // Blinks, to be found among the other boxes.
    document.querySelectorAll('#chart g.node').forEach((element) => {
      element.classList.remove('branch-target');
      if (element.getAttribute('data-node-id') === targetId) {
        // Reading a size starts the animation again after a second click.
        element.getBoundingClientRect();
        element.classList.add('branch-target');
      }
    });
  };

  /** In the transit map, clicking a marriage folds or unfolds its children. */
  private handleFamilyClick = (info: ClickInfo) => {
    this.handleExpanderClick({nodeId: info.nodeId, slot: 'children'});
  };

  private buildConfig(
    props: ChartProps,
    graph: ModelGraph,
    intl: IntlShape,
    animate: boolean,
  ): ChartConfig<ViewerChartTheme> {
    const locale = intl.locale;
    const fontFamily = getFontFamilyStack(
      props.fontFamily ?? DEFAULT_FONT_FAMILY,
    );
    const colorTarget = props.colorTarget ?? 'background';
    const schemes = buildSchemes(
      props.colors,
      graph,
      props.look,
      props.reliability,
    );

    if (props.chartType === ChartType.Fancy) {
      const fancy = createFancyConfig({
        model: graph,
        schemes,
        animate: false,
        expanders: false,
        updateSvgSize: false,
        maxDescendantGenerations: props.generationsDown,
        theme: {
          ...DEFAULT_FANCY_THEME,
          fontFamily,
          colorTarget,
        },
        onPersonClick: this.handlePersonClick,
        onLayout: this.handleLayout,
      });
      return fancy as ChartConfig<ViewerChartTheme>;
    }

    const hideId = (person: PersonRecord) =>
      props.hideIds === Ids.HIDE ||
      Boolean(person.hideId) ||
      person.id.startsWith(PRIVATE_ID_PREFIX);
    const hideSex = props.hideSex === Sex.HIDE;

    if (props.chartType === ChartType.Transit) {
      const transit = createTransitConfig({
        graph,
        locale,
        labels: transitLabels(intl),
        schemes,
        coloredLines: props.colors !== ChartColors.NO_COLOR,
        fontFamily,
        colorTarget,
        hideId,
        hideSex,
        animate,
        maxAncestorGenerations: props.generationsUp,
        maxDescendantGenerations: props.generationsDown,
        onPersonClick: this.handlePersonClick,
        onFamilyClick: this.handleFamilyClick,
        onExpanderClick: this.handleExpanderClick,
        onLayout: this.handleLayout,
      });
      return transit as ChartConfig<ViewerChartTheme>;
    }

    const nodePlugin = createViewerDetailedPlugin({
      inWords: props.dateLabels !== DateLabels.SYMBOLS,
      model: graph,
      locale,
      hideId,
      hideSex,
      showOccupations: props.occupations === Occupations.SHOW,
      showTitles: props.titles === Titles.SHOW,
    });

    return {
      graph,
      chart:
        props.chartType === ChartType.Relatives ? 'relatives' : 'hourglass',
      direction: 'down',
      maxAncestorGenerations: props.generationsUp,
      maxDescendantGenerations: props.generationsDown,
      expanders: true,
      animate,
      updateSvgSize: false,
      nodePlugin,
      schemes,
      layers: [
        ...(props.generationRows === GenerationRows.ALIGNED_LINES
          ? [generationLinesLayer(), createDefaultLinkLayer()]
          : []),
        ...(this.drawsBranchesOnce(props)
          ? [
              repeatedBranchesLayer<ViewerChartTheme>({
                getRepeated: () => this.repeatedPlan?.repeated ?? [],
                label: intl.formatMessage({
                  id: 'chart.repeated.label',
                  defaultMessage: 'see',
                }),
                tooltip: intl.formatMessage({
                  id: 'chart.repeated.tooltip',
                  defaultMessage:
                    'This branch is already drawn somewhere else: go there',
                }),
                onClick: this.showRepeatedBranch,
              }),
            ]
          : []),
      ],
      theme: {
        fontFamily,
        colorTarget,
        generationSpacing: 34,
        ...lookTheme(props.look),
      },
      overrideCss: props.look ? chartLookCss('{scope}', props.look) : undefined,
      onPersonClick: this.handlePersonClick,
      onExpanderClick: this.handleExpanderClick,
      onLayout: this.handleLayout,
    };
  }

  private syncViewport(
    layout: LayoutResult,
    options: {
      animate: boolean;
      resetPosition: boolean;
      anchor?: ScrollAnchor;
    },
  ) {
    const svg = select('#chartSvg');
    const parent = select('#svgContainer').node() as Element | null;
    if (!parent) {
      return;
    }
    keepMiddleOnResize();
    const scale = zoomTransform(parent).k;
    const extent: [number, number] = calculateScaleExtent(
      parent,
      scale,
      layout,
    );

    this.zoomBehavior = zoom()
      .scaleExtent(extent)
      .constrain(constrainToMargin(layout.size))
      .on('zoom', (event) => {
        zoomed(layout.size, event);
        this.scheduleCull();
      });

    select(parent)
      .on('scroll', () => {
        scrolled();
        this.scheduleCull();
      })
      .call(this.zoomBehavior);
    this.scheduleCull();

    const scrollTopTween = (scrollTop: number) => () => {
      const i = interpolateNumber(parent.scrollTop, scrollTop);
      return (t: number) => {
        parent.scrollTop = i(t);
      };
    };
    const scrollLeftTween = (scrollLeft: number) => () => {
      const i = interpolateNumber(parent.scrollLeft, scrollLeft);
      return (t: number) => {
        parent.scrollLeft = i(t);
      };
    };

    const [offsetX, offsetY] = viewMargin(parent);
    const dx = parent.clientWidth / 2 - offsetX - layout.origin[0] * scale;
    const dy = parent.clientHeight / 2 - offsetY - layout.origin[1] * scale;

    let targetScrollLeft: number | undefined;
    let targetScrollTop: number | undefined;
    if (options.resetPosition) {
      targetScrollLeft = -dx;
      targetScrollTop = -dy;
    } else if (options.anchor) {
      // After a click on a [+]/[-] button, keep the clicked node where it was
      // on the screen, so that the branch appears or disappears around it.
      const anchor = options.anchor;
      const anchorNode = layout.nodes.find((node) => node.id === anchor.nodeId);
      if (anchorNode) {
        const anchorOffset = anchorNode.expanderAnchors[anchor.slot];
        const [anchorX, anchorY] = toContainerPoint(
          layout,
          offsetX,
          offsetY,
          scale,
          anchorNode.x + anchorOffset.x,
          anchorNode.y + anchorOffset.y,
        );
        let scrollLeft = parent.scrollLeft + anchorX - anchor.x;
        let scrollTop = parent.scrollTop + anchorY - anchor.y;

        // In a wide chart, the branch shown again by a [+] button can be far
        // from the button. If it would be out of view, center it.
        const revealed = anchor.revealed
          ? getRevealedNodes(layout, anchorNode.id, anchor.revealed)
          : [];
        if (revealed.length > 0) {
          const [revealedX, revealedY] = toContainerPoint(
            layout,
            offsetX,
            offsetY,
            scale,
            revealed.reduce((sum, node) => sum + node.x, 0) / revealed.length,
            revealed.reduce((sum, node) => sum + node.y, 0) / revealed.length,
          );
          const margin = 100;
          if (
            revealedX < scrollLeft + margin ||
            revealedX > scrollLeft + parent.clientWidth - margin
          ) {
            scrollLeft = revealedX - parent.clientWidth / 2;
          }
          if (
            revealedY < scrollTop + margin ||
            revealedY > scrollTop + parent.clientHeight - margin
          ) {
            scrollTop = revealedY - parent.clientHeight / 2;
          }
        }
        targetScrollLeft = scrollLeft;
        targetScrollTop = scrollTop;
      }
    }

    // The zoom may have been set before the first drawing (on a phone).
    select('#chart').attr('transform', `scale(${scale})`);
    // Interrupt any in-flight viewport transition so rapid clicks stay synchronized.
    svg.interrupt();
    svg.style('margin', `${offsetY}px ${offsetX}px`);

    if (options.animate) {
      const svgTransition = svg
        .transition()
        .delay(ANIMATION_FADE_MS)
        .duration(ANIMATION_MOVE_MS);
      svgTransition
        .attr('width', layout.size[0] * scale)
        .attr('height', layout.size[1] * scale);
      if (targetScrollLeft !== undefined && targetScrollTop !== undefined) {
        svgTransition
          .tween('scrollLeft', scrollLeftTween(targetScrollLeft))
          .tween('scrollTop', scrollTopTween(targetScrollTop));
      }
    } else {
      svg
        .attr('width', layout.size[0] * scale)
        .attr('height', layout.size[1] * scale);
      if (targetScrollLeft !== undefined && targetScrollTop !== undefined) {
        parent.scrollLeft = targetScrollLeft;
        parent.scrollTop = targetScrollTop;
      }
    }
  }

  /**
   * Renders the chart or performs a transition animation to a new state,
   * retaining a single Topola 4 `Chart` instance across config toggles.
   */
  renderChart(
    props: ChartProps,
    intl: IntlShape,
    args: {
      initialRender: boolean;
      resetPosition: boolean;
      limitsChanged?: boolean;
      expandAll?: boolean;
    } = {
      initialRender: false,
      resetPosition: false,
    },
  ) {
    this.latestProps = props;

    // Nothing changed — the SVG is already correct. Skip re-render.
    if (
      !args.initialRender &&
      !args.resetPosition &&
      !args.limitsChanged &&
      !args.expandAll
    ) {
      return;
    }

    // Freeze changing selection after initial rendering.
    if (
      this.chart &&
      !args.initialRender &&
      !args.limitsChanged &&
      !args.expandAll &&
      props.freezeAnimation
    ) {
      return;
    }

    const activeFont = props.fontFamily ?? DEFAULT_FONT_FAMILY;
    void ensureChartFontLoaded(activeFont);

    if (!this.graph || this.lastData !== props.data) {
      this.graph = createModelGraph(props.data);
      this.lastData = props.data;
    }

    if (
      this.lastChartType !== props.chartType ||
      this.lastStartIndi !== props.selection.id ||
      this.lastRepeatedBranches !== props.repeatedBranches
    ) {
      this.expandAll();
      this.lastRepeatedBranches = props.repeatedBranches;
      this.lastChartType = props.chartType;
      this.lastStartIndi = props.selection.id;
    }

    const isFirstMount = !this.chart;
    if (isFirstMount && isSmallScreen()) {
      // On a phone, the chart opens zoomed out: at full size, one box is
      // almost as wide as the screen.
      const parent = select('#svgContainer');
      if (parent.node()) {
        parent.property('__zoom', zoomIdentity.scale(SMALL_SCREEN_SCALE));
      }
    }
    const shouldAnimate =
      !isFirstMount &&
      !args.initialRender &&
      !props.freezeAnimation &&
      props.chartType !== ChartType.Fancy;

    // The viewport follows from handleLayout.
    this.resetPositionOnLayout = args.resetPosition;
    this.recenterOnFontLoad =
      args.resetPosition && !isChartFontLoaded(activeFont);
    const viewState = this.viewState(props);
    let chart = this.chart;
    if (!chart) {
      const containerNode = select('#chart').node() as HTMLElement | null;
      if (containerNode) {
        containerNode.innerHTML = '';
      }
      chart = createChart<ViewerChartTheme>({
        svg: '#chart',
        config: this.buildConfig(props, this.graph, intl, false),
      });
      this.chart = chart;
      chart.update(viewState);
    } else if (args.initialRender) {
      // A different look or different data: nothing of the old config stays.
      chart.setConfig(
        this.buildConfig(props, this.graph, intl, false),
        viewState,
      );
    } else if (args.limitsChanged) {
      const limitPatch =
        props.chartType === ChartType.Fancy
          ? {maxDescendantGenerations: props.generationsDown}
          : {
              maxAncestorGenerations: props.generationsUp,
              maxDescendantGenerations: props.generationsDown,
            };
      chart.patchConfig({...limitPatch, animate: shouldAnimate}, viewState);
    } else {
      chart.patchConfig({animate: shouldAnimate});
      chart.update(viewState);
    }

    if (props.chartType !== ChartType.Fancy) {
      chart.patchConfig({animate: true});
    }
  }
}

export {ZOOM_FACTOR};
