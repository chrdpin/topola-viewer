import {describe, expect, it} from 'vitest';
import {
  argsToConfig,
  configToArgs,
  DEFALUT_CONFIG,
  GenerationLimit,
  getGenerationsDown,
  getGenerationsUp,
  Occupations,
  Reliability,
  RepeatedBranches,
  Titles,
} from './config';

describe('configToArgs', () => {
  it('removes occupations, titles, and generation limits from the URL when default', () => {
    const args = configToArgs(DEFALUT_CONFIG);
    // null removes a previous value from the URL (see getUrlForArgs).
    expect(args.o).toBeNull();
    expect(args.t).toBeNull();
    expect(args.gu).toBeNull();
    expect(args.gd).toBeNull();
  });

  it('writes occupations, titles, and generation limits to the URL when set', () => {
    const config = {
      ...DEFALUT_CONFIG,
      occupations: Occupations.SHOW,
      titles: Titles.SHOW,
      generationsUp: GenerationLimit.LIMITED,
      generationsUpCount: 4,
      generationsDown: GenerationLimit.LIMITED,
      generationsDownCount: 0,
    };
    const args = configToArgs(config);
    expect(args.o).toBe('s');
    expect(args.t).toBe('s');
    expect(args.gu).toBe('4');
    expect(args.gd).toBe('0');
    expect(getGenerationsUp(config)).toBe(4);
    expect(getGenerationsDown(config)).toBe(0);
  });

  it('writes the reliability to the URL only when it is hidden', () => {
    expect(configToArgs(DEFALUT_CONFIG).q).toBeNull();
    const config = {...DEFALUT_CONFIG, reliability: Reliability.HIDE};
    expect(configToArgs(config).q).toBe('h');
    expect(argsToConfig({q: 'h'}).reliability).toBe(Reliability.HIDE);
    expect(argsToConfig({}).reliability).toBe(Reliability.SHOW);
  });

  it('writes the repeated branches to the URL only when shown once', () => {
    expect(configToArgs(DEFALUT_CONFIG).rb).toBeNull();
    const config = {
      ...DEFALUT_CONFIG,
      repeatedBranches: RepeatedBranches.ONCE,
    };
    expect(configToArgs(config).rb).toBe('1');
    expect(argsToConfig({rb: '1'}).repeatedBranches).toBe(
      RepeatedBranches.ONCE,
    );
  });

  it('returns undefined generation limits when set to ALL', () => {
    expect(getGenerationsUp(DEFALUT_CONFIG)).toBeUndefined();
    expect(getGenerationsDown(DEFALUT_CONFIG)).toBeUndefined();
  });
});
