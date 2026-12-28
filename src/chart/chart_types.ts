import {ModelData} from 'topola/model';
import {ColorTarget} from 'topola/toolkit';
import {
  AllowedFont,
  ChartColors,
  DateLabels,
  GenerationRows,
  Ids,
  Occupations,
  PlaceDisplay,
  Reliability,
  RepeatedBranches,
  Sex,
  Titles,
} from '../sidepanel/config/config';
import {ChartLook} from '../theme/chart_look';
import {IndiInfo} from '../util/gedcom_util';

export type {IndiInfo};

/** Supported chart types. */
export enum ChartType {
  Hourglass,
  Relatives,
  Donatso,
  Fancy,
  Transit,
  /** Every person of the file at once. */
  Full,
}

export interface ChartProps {
  data: ModelData;
  selection: IndiInfo;
  chartType: ChartType;
  onSelection: (indiInfo: IndiInfo) => void;
  onDetailSelection: (indiInfo: IndiInfo) => void;
  freezeAnimation?: boolean;
  colors?: ChartColors;
  /** Colours of the current look (style and light or dark mode). */
  look?: ChartLook;
  colorTarget?: ColorTarget;
  fontFamily?: AllowedFont;
  hideIds?: Ids;
  hideSex?: Sex;
  occupations?: Occupations;
  dateLabels?: DateLabels;
  /** Whether less reliable data is drawn with dashes. */
  reliability?: Reliability;
  generationRows?: GenerationRows;
  /** Whether branches reached by several ways are drawn each time. */
  repeatedBranches?: RepeatedBranches;
  titles?: Titles;
  placeDisplay?: PlaceDisplay;
  placeCount?: number;
  /** Generations shown above the selected person (undefined: all). */
  generationsUp?: number;
  /** Generations shown below the selected person (undefined: all). */
  generationsDown?: number;
  /** Incremented to expand all the branches collapsed with [-] buttons. */
  expandAllRequest?: number;
  /** Called once after the initial layout and SVG render completes. */
  onFirstRender?: () => void;
}
