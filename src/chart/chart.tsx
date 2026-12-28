import {useEffect, useMemo, useRef, useState} from 'react';
import {useIntl} from 'react-intl';
import {GenerationRows, PlaceDisplay} from '../sidepanel/config/config';
import {DEFAULT_PLACE_DISPLAY_COUNT, shortenPlace} from '../util/place_util';
import {usePrevious} from '../util/previous-hook';
import {ChartProps} from './chart_types';
import {ChartWrapper, keepMiddleOnResize, ZOOM_FACTOR} from './chart_wrapper';
import {GenerationLabels} from './generation_labels';
import {GenerationLabelPosition} from './generation_lines';

export function Chart(props: ChartProps) {
  const chartWrapper = useRef(new ChartWrapper());
  const prevProps = usePrevious(props);
  const intl = useIntl();
  const prevLocale = usePrevious(intl.locale);

  const placeDisplay = props.placeDisplay ?? PlaceDisplay.FULL;
  const placeCount = props.placeCount ?? DEFAULT_PLACE_DISPLAY_COUNT;

  const processedData = useMemo(() => {
    if (placeDisplay === PlaceDisplay.FULL) {
      return props.data;
    }
    return {
      ...props.data,
      indis: props.data.indis.map((indi) => ({
        ...indi,
        birth: indi.birth
          ? {
              ...indi.birth,
              place: shortenPlace(indi.birth.place, placeDisplay, placeCount),
            }
          : undefined,
        death: indi.death
          ? {
              ...indi.death,
              place: shortenPlace(indi.death.place, placeDisplay, placeCount),
            }
          : undefined,
      })),
      fams: props.data.fams.map((fam) => ({
        ...fam,
        marriage: fam.marriage
          ? {
              ...fam.marriage,
              place: shortenPlace(fam.marriage.place, placeDisplay, placeCount),
            }
          : undefined,
      })),
    };
  }, [props.data, placeDisplay, placeCount]);

  useEffect(() => {
    const wrapper = chartWrapper.current;
    return () => {
      wrapper.dispose();
    };
  }, []);

  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const observer = new ResizeObserver(keepMiddleOnResize);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Names of the generations, kept on the left of the screen: placed again
  // at each frame, as the chart moves, zooms and animates.
  const [labels, setLabels] = useState<GenerationLabelPosition[]>([]);
  const showLabels = props.generationRows === GenerationRows.ALIGNED_LINES;
  useEffect(() => {
    if (!showLabels) {
      setLabels([]);
      return;
    }
    let frame = 0;
    let last = '';
    const tick = () => {
      const next = chartWrapper.current.generationLabels(intl);
      const key = JSON.stringify(next);
      if (key !== last) {
        last = key;
        setLabels(next);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [showLabels, intl]);

  useEffect(() => {
    const propsWithProcessedData: ChartProps = {...props, data: processedData};
    if (prevProps) {
      // Collapsed branches are kept when settings change, but not when
      // expanding all branches or loading another tree.
      const expandAllChanged =
        props.expandAllRequest !== prevProps.expandAllRequest;
      if (expandAllChanged || props.data !== prevProps.data) {
        chartWrapper.current.expandAll();
      }
      const initialRender =
        props.data !== prevProps.data ||
        props.chartType !== prevProps.chartType ||
        props.colors !== prevProps.colors ||
        props.look !== prevProps.look ||
        props.colorTarget !== prevProps.colorTarget ||
        props.fontFamily !== prevProps.fontFamily ||
        props.hideIds !== prevProps.hideIds ||
        props.hideSex !== prevProps.hideSex ||
        props.occupations !== prevProps.occupations ||
        props.dateLabels !== prevProps.dateLabels ||
        props.reliability !== prevProps.reliability ||
        props.generationRows !== prevProps.generationRows ||
        props.repeatedBranches !== prevProps.repeatedBranches ||
        props.titles !== prevProps.titles ||
        props.placeDisplay !== prevProps.placeDisplay ||
        props.placeCount !== prevProps.placeCount ||
        intl.locale !== prevLocale;
      const limitsChanged =
        props.generationsUp !== prevProps.generationsUp ||
        props.generationsDown !== prevProps.generationsDown;
      const resetPosition =
        props.chartType !== prevProps.chartType ||
        props.data !== prevProps.data ||
        props.selection.id !== prevProps.selection.id ||
        props.selection.generation !== prevProps.selection.generation ||
        limitsChanged ||
        expandAllChanged;
      chartWrapper.current.renderChart(propsWithProcessedData, intl, {
        initialRender,
        resetPosition,
        limitsChanged,
        expandAll: expandAllChanged,
      });
    } else {
      chartWrapper.current.renderChart(propsWithProcessedData, intl, {
        initialRender: true,
        resetPosition: true,
      });
      // Clear the loading pill now that the chart SVG is in the DOM.
      props.onFirstRender?.();
    }
  });

  return (
    <div id="svgContainer" ref={containerRef}>
      <div className="zoom">
        <button
          className="zoom-in"
          onClick={() => chartWrapper.current.zoom(ZOOM_FACTOR)}
        >
          +
        </button>
        <button
          className="zoom-out"
          onClick={() => chartWrapper.current.zoom(1 / ZOOM_FACTOR)}
        >
          −
        </button>
      </div>
      <svg id="chartSvg">
        <g id="chart" data-testid="chart" />
      </svg>
      <GenerationLabels labels={labels} />
    </div>
  );
}
