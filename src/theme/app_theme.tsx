import {
  createTheme,
  localStorageColorSchemeManager,
  MantineColorsTuple,
  MantineProvider,
  useComputedColorScheme,
} from '@mantine/core';
import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {AppStyle, ChartLook, getChartLook} from './chart_look';

const STYLE_KEY = 'arbre-style';
const COLOR_SCHEME_KEY = 'arbre-mode';

const SAPIN: MantineColorsTuple = [
  '#e9f7f2',
  '#d3eee4',
  '#a8dcc9',
  '#7ccbad',
  '#5cc2a0',
  '#3f9e80',
  '#337f69',
  '#2f6f5e',
  '#245647',
  '#183b31',
];

const NOYER: MantineColorsTuple = [
  '#f8efe2',
  '#efdcc0',
  '#e3c595',
  '#d4a466',
  '#c08a4c',
  '#a06c38',
  '#86552c',
  '#6e4224',
  '#56331c',
  '#3d2413',
];

// Mantine's dark palette: [0] is the text, [4] the borders, [6] the inputs
// and [7] the page.
const DARK_MODERNE: MantineColorsTuple = [
  '#e6e9ed',
  '#b8c0c9',
  '#8d98a5',
  '#5f6b78',
  '#3a434e',
  '#2a313a',
  '#1b2027',
  '#111418',
  '#0c0f12',
  '#08090b',
];

const DARK_CHALEUREUX: MantineColorsTuple = [
  '#eadcc2',
  '#cdbb9c',
  '#a8957a',
  '#86745b',
  '#5e4d39',
  '#3a3026',
  '#28211a',
  '#1c1712',
  '#15110d',
  '#0e0b08',
];

const SANS = "Montserrat, 'Helvetica Neue', Arial, Helvetica, sans-serif";
const SERIF = "Lora, Georgia, 'Times New Roman', serif";

const THEMES = {
  moderne: createTheme({
    fontFamily: SANS,
    headings: {fontFamily: SANS},
    colors: {sapin: SAPIN, dark: DARK_MODERNE},
    primaryColor: 'sapin',
    primaryShade: {light: 7, dark: 4},
    autoContrast: true,
    defaultRadius: 'md',
  }),
  chaleureux: createTheme({
    fontFamily: SERIF,
    headings: {fontFamily: SERIF},
    colors: {noyer: NOYER, dark: DARK_CHALEUREUX},
    primaryColor: 'noyer',
    primaryShade: {light: 7, dark: 3},
    autoContrast: true,
    defaultRadius: 'xs',
  }),
};

function isAppStyle(value: unknown): value is AppStyle {
  return value === 'moderne' || value === 'chaleureux';
}

function readStoredStyle(): AppStyle {
  try {
    const stored = localStorage.getItem(STYLE_KEY);
    return isAppStyle(stored) ? stored : 'moderne';
  } catch {
    return 'moderne';
  }
}

interface AppStyleContextValue {
  style: AppStyle;
  setStyle: (style: AppStyle) => void;
}

const AppStyleContext = createContext<AppStyleContextValue>({
  style: 'moderne',
  setStyle: () => undefined,
});

const colorSchemeManager = localStorageColorSchemeManager({
  key: COLOR_SCHEME_KEY,
});

/**
 * The look of the app: the style ("Moderne" or "Chaleureux") is kept here and
 * written on <html data-style>, the colour scheme (light, dark or automatic)
 * is kept by Mantine on <html data-mantine-color-scheme>. index.css reads
 * both attributes.
 */
export function AppThemeProvider(props: {children: ReactNode}) {
  const [style, setStyleState] = useState<AppStyle>(readStoredStyle);

  useEffect(() => {
    document.documentElement.dataset.style = style;
  }, [style]);

  const value = useMemo(
    () => ({
      style,
      setStyle: (newStyle: AppStyle) => {
        setStyleState(newStyle);
        try {
          localStorage.setItem(STYLE_KEY, newStyle);
        } catch {
          // The choice then lasts until the page is closed.
        }
      },
    }),
    [style],
  );

  return (
    <AppStyleContext.Provider value={value}>
      <MantineProvider
        theme={THEMES[style]}
        colorSchemeManager={colorSchemeManager}
        defaultColorScheme="auto"
      >
        {props.children}
      </MantineProvider>
    </AppStyleContext.Provider>
  );
}

export function useAppStyle(): AppStyleContextValue {
  return useContext(AppStyleContext);
}

/** The colours of the charts for the current style and colour scheme. */
export function useChartLook(): ChartLook {
  const {style} = useAppStyle();
  const scheme = useComputedColorScheme('light', {
    getInitialValueInEffect: false,
  });
  return getChartLook(style, scheme);
}
