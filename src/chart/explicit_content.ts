import {formatDateOrRange} from 'topola/model';
import {
  createDetailedNodePlugin,
  DetailedFamilyContext,
  DetailedNodePluginOptions,
  DetailedPersonContext,
  HidePersonBadgePredicate,
} from 'topola/presets';
import {BadgeLine, SymbolLine} from 'topola/toolkit';

/**
 * Box contents of the Detailed look with the events written in words
 * ("Né le 8 janv. 1940", "à Lyon") instead of the symbols *, + and ⚭, which
 * are hard to read for people who don't know them. Same lines and badges as
 * Topola's detailedPersonContent and detailedFamilyContent otherwise.
 */

type Sex = 'male' | 'female' | 'unknown';

interface Words {
  born: (sex: Sex) => string;
  died: (sex: Sex) => string;
  married: string;
  /** Joins the event word and the date, e.g. "Né" + "le 8 janv. 1940". */
  withDate: (word: string, date: string) => string;
  /** Joins the event word and the place, e.g. "Né" + "à Lyon". */
  withPlace: (word: string, place: string) => string;
  /** The place on its own line, after the date. */
  place: (place: string) => string;
}

const FRENCH: Words = {
  born: (sex) => (sex === 'female' ? 'Née' : sex === 'male' ? 'Né' : 'Né(e)'),
  died: (sex) =>
    sex === 'female' ? 'Décédée' : sex === 'male' ? 'Décédé' : 'Décédé(e)',
  married: 'Mariés',
  withDate: (word, date) => {
    // "1782 .. 1783" is a range: "entre 1782 et 1783".
    const range = date.match(/^(.+?) \.\. (.+)$/);
    if (range) {
      return `${word} entre ${range[1]} et ${range[2]}`;
    }
    // "le 8 janv. 1940", "en 1648", but "vers 1648", "avant 1700"...
    if (/^\d{1,4}( \?)?$/.test(date)) {
      return `${word} en ${date}`;
    }
    if (/^\d/.test(date)) {
      return `${word} le ${date}`;
    }
    return `${word} ${date}`;
  },
  withPlace: (word, place) => `${word} à ${place}`,
  place: (place) => `à ${place}`,
};

const ENGLISH: Words = {
  born: () => 'Born',
  died: () => 'Died',
  married: 'Married',
  withDate: (word, date) => {
    const range = date.match(/^(.+?) \.\. (.+)$/);
    return range
      ? `${word} between ${range[1]} and ${range[2]}`
      : `${word} ${date}`;
  },
  withPlace: (word, place) => `${word} in ${place}`,
  place: (place) => `in ${place}`,
};

export function wordsForLocale(locale: string | undefined): Words {
  return locale?.toLowerCase().startsWith('fr') ? FRENCH : ENGLISH;
}

function sexOf(sex: string | undefined): Sex {
  return sex === 'F' ? 'female' : sex === 'M' ? 'male' : 'unknown';
}

function uncertainSuffix(confidence: number | undefined) {
  return typeof confidence === 'number' && Math.floor(confidence) <= 1
    ? ' ?'
    : '';
}

type EventLike = Parameters<typeof formatDateOrRange>[0] & {
  place?: string;
  confidence?: number;
};

/** The lines of one event: "Né le …" then "à …", or "Né à …". */
function eventLines(
  word: string,
  event: EventLike | undefined,
  words: Words,
  locale: string | undefined,
): SymbolLine[] {
  if (!event) {
    return [];
  }
  const rawDate = formatDateOrRange(event, locale);
  const date = rawDate ? rawDate + uncertainSuffix(event.confidence) : '';
  const place = event.place ?? '';
  const line = (text: string): SymbolLine => ({
    role: 'details',
    symbol: '',
    text,
  });
  if (date && place) {
    return [line(words.withDate(word, date)), line(words.place(place))];
  }
  if (date) {
    return [line(words.withDate(word, date))];
  }
  if (place) {
    return [line(words.withPlace(word, place))];
  }
  return [];
}

const SEX_SYMBOLS: Record<string, string> = {F: '\u2640', M: '\u2642'};

function hidden(
  person: DetailedPersonContext['person'] | undefined,
  recordFlag: boolean | undefined,
  predicate: HidePersonBadgePredicate | undefined,
): boolean {
  if (recordFlag) {
    return true;
  }
  if (typeof predicate === 'function') {
    return person ? predicate(person) : false;
  }
  return Boolean(predicate);
}

export interface ExplicitContentOptions {
  locale?: string;
  hideId?: HidePersonBadgePredicate;
  hideSex?: HidePersonBadgePredicate;
  showOccupations?: boolean;
  showTitles?: boolean;
}

export function explicitPersonContent(
  ctx: DetailedPersonContext,
  options: ExplicitContentOptions,
) {
  const {person, personId} = ctx;
  const words = wordsForLocale(options.locale);
  const sex = sexOf(person?.sex);
  const firstName = person?.firstName ?? '';
  const lastName = person?.lastName ?? '';
  const maidenName = person?.maidenName ?? '';
  const surnameLine =
    lastName && maidenName && lastName !== maidenName
      ? `${lastName} (${maidenName})`
      : lastName || maidenName;

  const symbolLines: SymbolLine[] = [
    ...eventLines(words.born(sex), person?.birth, words, options.locale),
  ];
  const deathLines = eventLines(
    words.died(sex),
    person?.death,
    words,
    options.locale,
  );
  if (deathLines.length) {
    symbolLines.push(...deathLines);
  } else if (person?.death?.confirmed) {
    symbolLines.push({role: 'details', symbol: '', text: words.died(sex)});
  }
  if (options.showOccupations) {
    for (const occupation of person?.occupations ?? []) {
      if (occupation) {
        symbolLines.push({role: 'details', symbol: '\u26CF', text: occupation});
      }
    }
  }
  if (options.showTitles) {
    for (const title of person?.titles ?? []) {
      if (title) {
        symbolLines.push({role: 'details', symbol: '\u2655', text: title});
      }
    }
  }

  const badges: BadgeLine[] = [];
  if (!hidden(person, person?.hideId, options.hideId) && personId) {
    badges.push({role: 'id', position: 'left', text: personId});
  }
  const sexSymbol = person?.sex ? SEX_SYMBOLS[person.sex] : undefined;
  if (!hidden(person, person?.hideSex, options.hideSex) && sexSymbol) {
    badges.push({role: 'details', position: 'right', text: sexSymbol});
  }
  const imageUrl = person?.images?.[0]?.url;
  return {
    lines: [
      {role: 'name', text: firstName},
      {role: 'name', text: surnameLine},
    ],
    symbolLines,
    badges,
    ...(imageUrl !== undefined ? {imageUrl} : {}),
  };
}

export function explicitFamilyContent(
  ctx: DetailedFamilyContext,
  options: Pick<ExplicitContentOptions, 'locale'>,
) {
  const words = wordsForLocale(options.locale);
  return {
    symbolLines: eventLines(
      words.married,
      ctx.family?.marriage,
      words,
      options.locale,
    ),
  };
}

/**
 * Topola's Detailed node plug-in, with the events written in words when
 * `inWords` is true (the default of the app) or with symbols otherwise.
 */
export function createViewerDetailedPlugin(
  options: DetailedNodePluginOptions & {inWords: boolean},
) {
  const {inWords, ...pluginOptions} = options;
  if (!inWords) {
    return createDetailedNodePlugin(pluginOptions);
  }
  const contentOptions: ExplicitContentOptions = {
    locale: options.locale,
    hideId: options.hideId,
    hideSex: options.hideSex,
    showOccupations: options.showOccupations,
    showTitles: options.showTitles,
  };
  return createDetailedNodePlugin({
    ...pluginOptions,
    personContent: (ctx) => explicitPersonContent(ctx, contentOptions),
    familyContent: (ctx) => explicitFamilyContent(ctx, contentOptions),
  });
}
