import {TwoToneColor} from 'topola/core';

/** The two looks the person can choose. */
export type AppStyle = 'moderne' | 'chaleureux';

/** Light or dark, once "automatic" is resolved. */
export type ResolvedScheme = 'light' | 'dark';

/**
 * Colours of the charts for one look. Literal colours, not CSS variables,
 * because the exported and printed charts are drawn outside the page.
 */
export interface ChartLook {
  /** Background of the chart area, also used for exports. */
  background: string;
  boxFill: string;
  boxStroke: string;
  textColor: string;
  linkColor: string;
  generationPalette?: Record<string, TwoToneColor>;
  sexPalette?: Record<string, TwoToneColor>;
}

function generationPalette(
  pairs: ReadonlyArray<readonly [string, string]>,
): Record<string, TwoToneColor> {
  return Object.fromEntries(
    pairs.map(([fill, accent], i) => [`gen-${i}`, {fill, accent}]),
  );
}

const WARM_LIGHT_GENERATIONS = generationPalette([
  ['#eae5d1', '#776831'],
  ['#deead1', '#557731'],
  ['#d1ead4', '#317739'],
  ['#d1eae4', '#317766'],
  ['#d1e6ea', '#316b77'],
  ['#d1dfea', '#315677'],
  ['#d1d5ea', '#313b77'],
  ['#e1d1ea', '#5d3177'],
  ['#ead1e6', '#77316b'],
  ['#ead1dd', '#773151'],
  ['#ead1d1', '#773131'],
  ['#eaddd1', '#775131'],
]);

const MODERN_DARK_GENERATIONS = generationPalette([
  ['#453e27', '#ddca88'],
  ['#364527', '#b3dd88'],
  ['#27452a', '#88dd92'],
  ['#27453d', '#88ddc8'],
  ['#273f45', '#88cedd'],
  ['#273745', '#88b5dd'],
  ['#272b45', '#8894dd'],
  ['#392745', '#bd88dd'],
  ['#45273f', '#dd88ce'],
  ['#452734', '#dd88ae'],
  ['#452727', '#dd8888'],
  ['#453427', '#ddae88'],
]);

const WARM_DARK_GENERATIONS = generationPalette([
  ['#3e3928', '#cbbc86'],
  ['#333e28', '#a9cb86'],
  ['#283e2a', '#86cb8d'],
  ['#283e39', '#86cbba'],
  ['#283a3e', '#86bfcb'],
  ['#28343e', '#86abcb'],
  ['#282b3e', '#868fcb'],
  ['#36283e', '#b186cb'],
  ['#3e283a', '#cb86bf'],
  ['#3e2832', '#cb86a5'],
  ['#3e2828', '#cb8686'],
  ['#3e3228', '#cba586'],
]);

const LOOKS: Record<AppStyle, Record<ResolvedScheme, ChartLook>> = {
  moderne: {
    // Topola's own colours, on white.
    light: {
      background: '#ffffff',
      boxFill: '#ffffff',
      boxStroke: '#000000',
      textColor: '#000000',
      linkColor: '#000000',
    },
    dark: {
      background: '#111418',
      boxFill: '#1b2027',
      boxStroke: '#8d98a5',
      textColor: '#e6e9ed',
      linkColor: '#8d98a5',
      generationPalette: MODERN_DARK_GENERATIONS,
      sexPalette: {
        male: {fill: '#1d2a3d', accent: '#6d9cf0'},
        female: {fill: '#35202b', accent: '#ef7ea6'},
        unknown: {fill: '#2a313a', accent: '#b8c0c9'},
        'sex-family': {fill: '#2a313a', accent: '#e6e9ed'},
      },
    },
  },
  chaleureux: {
    light: {
      background: '#fbf5e8',
      boxFill: '#fffaf0',
      boxStroke: '#5a4330',
      textColor: '#3b2d1f',
      linkColor: '#7d6a52',
      generationPalette: WARM_LIGHT_GENERATIONS,
      sexPalette: {
        male: {fill: '#e3ebee', accent: '#4f6d7a'},
        female: {fill: '#f3e1dc', accent: '#9b4f4a'},
        unknown: {fill: '#efe5d0', accent: '#7d6a52'},
        'sex-family': {fill: '#efe5d0', accent: '#3b2d1f'},
      },
    },
    dark: {
      background: '#1c1712',
      boxFill: '#28211a',
      boxStroke: '#a8957a',
      textColor: '#eadcc2',
      linkColor: '#a8957a',
      generationPalette: WARM_DARK_GENERATIONS,
      sexPalette: {
        male: {fill: '#2a3236', accent: '#8fb1bf'},
        female: {fill: '#3a2823', accent: '#d99a8f'},
        unknown: {fill: '#3a3026', accent: '#cdbb9c'},
        'sex-family': {fill: '#3a3026', accent: '#eadcc2'},
      },
    },
  },
};

export function getChartLook(
  style: AppStyle,
  scheme: ResolvedScheme,
): ChartLook {
  return LOOKS[style][scheme];
}

/** CSS for Topola's own parts that the theme fields don't reach. */
export function chartLookCss(scope: string, look: ChartLook): string {
  return `${scope} .expander { fill: ${look.boxFill}; stroke: ${look.textColor}; }`;
}
