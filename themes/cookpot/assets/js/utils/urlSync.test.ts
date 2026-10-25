// @vitest-environment jsdom
import { describe, expect, test, beforeEach, vi } from 'vitest';
import {
  getUrlParams,
  updateUrlParams,
  onUrlChange,
  parseRecipePortionToken,
  permalinkToCode,
  codeToPermalink,
  buildCookUrl,
  isValidTimeParam,
  parseTimeParamToMs,
  formatMsToTimeInput,
} from './urlSync';

describe('urlSync utility', () => {
  beforeEach(() => {
    // Reset window.location.search and history state
    window.history.replaceState(null, '', '/');
  });

  test('getUrlParams returns current URLSearchParams', () => {
    window.history.replaceState(null, '', '/?q=chicken&tag=dinner');
    const params = getUrlParams();
    expect(params.get('q')).toBe('chicken');
    expect(params.get('tag')).toBe('dinner');
  });

  test('updateUrlParams merges updates without deleting unrelated params', () => {
    window.history.replaceState(null, '', '/?existing=keepMe');

    updateUrlParams({ newKey: 'newValue' }, 'replace', 0);

    expect(window.location.search).toBe('?existing=keepMe&newKey=newValue');
  });

  test('updateUrlParams deletes param when value is null or empty string', () => {
    window.history.replaceState(null, '', '/?a=1&b=2');

    updateUrlParams({ b: null }, 'replace', 0);

    expect(window.location.search).toBe('?a=1');
  });

  test('notifies registered listeners on URL update', () => {
    const callback = vi.fn();
    const unsubscribe = onUrlChange(callback);

    updateUrlParams({ test: '123' }, 'replace', 0);

    expect(callback).toHaveBeenCalled();
    const params: URLSearchParams = callback.mock.calls[0][0];
    expect(params.get('test')).toBe('123');

    unsubscribe();
  });

  test('parseRecipePortionToken parses code and portions correctly', () => {
    expect(parseRecipePortionToken('tacos2')).toEqual({
      code: 'tacos',
      portions: 2,
    });
    expect(parseRecipePortionToken('pasta12')).toEqual({
      code: 'pasta',
      portions: 12,
    });
    expect(parseRecipePortionToken('c4')).toEqual({
      code: 'c',
      portions: 4,
    });
    expect(parseRecipePortionToken('chicken-soup')).toEqual({
      code: 'chicken-soup',
      portions: null,
    });
  });

  test('permalinkToCode and codeToPermalink map recipes correctly', () => {
    const recipes = [
      { permalink: '/recipes/chicken-tacos/', shortId: 'rec1' },
      { permalink: '/recipes/pasta/' },
    ];

    expect(permalinkToCode('/recipes/chicken-tacos/', recipes)).toBe('rec1');
    expect(permalinkToCode('/recipes/pasta/', recipes)).toBe('/recipes/pasta/');

    expect(codeToPermalink('rec1', recipes)).toBe('/recipes/chicken-tacos/');
    expect(codeToPermalink('unknown', recipes)).toBe('/unknown/');
  });

  test('buildCookUrl encodes recipe shortIds with normalized slug fallback', () => {
    const recipes = [
      { permalink: '/bang-bang-chicken/', shortId: 'bbc' },
      { permalink: '/asian-noodle-chicken-salad/', shortId: 'ancs' },
      { permalink: '/plain-pasta/' },
    ];

    expect(
      buildCookUrl(
        ['/asian-noodle-chicken-salad/', '/bang-bang-chicken/'],
        recipes,
      ),
    ).toBe('/cook/?recipes=ancs,bbc');

    expect(buildCookUrl(['bang-bang-chicken', '/plain-pasta/'], recipes)).toBe(
      '/cook/?recipes=bbc,plain-pasta',
    );

    expect(buildCookUrl(['/bang-bang-chicken/'], recipes, '18:30')).toBe(
      '/cook/?recipes=bbc&at=18:30',
    );

    expect(buildCookUrl(['/bang-bang-chicken/'], recipes, 'invalid')).toBe(
      '/cook/?recipes=bbc',
    );
  });

  test('isValidTimeParam, parseTimeParamToMs, and formatMsToTimeInput handle day rollover', () => {
    expect(isValidTimeParam('00:00')).toBe(true);
    expect(isValidTimeParam('18:45')).toBe(true);
    expect(isValidTimeParam('24:00')).toBe(false);
    expect(isValidTimeParam('6:30')).toBe(false);

    // Reference time: 2026-12-11 23:30 local
    const lateNight = new Date(2026, 11, 11, 23, 30, 0, 0).getTime();

    // Slightly in the past (within 1 hour): stays on same day (23:00)
    const slightPast = parseTimeParamToMs('23:00', lateNight);
    expect(slightPast).toBe(new Date(2026, 11, 11, 23, 0, 0, 0).getTime());

    // Midnight crossing (>1 hour earlier than 23:30): rolls to next day (00:15)
    const afterMidnight = parseTimeParamToMs('00:15', lateNight);
    expect(afterMidnight).toBe(new Date(2026, 11, 12, 0, 15, 0, 0).getTime());

    // Invalid input returns null
    expect(parseTimeParamToMs('bad', lateNight)).toBeNull();

    expect(
      formatMsToTimeInput(new Date(2026, 11, 11, 6, 5, 0, 0).getTime()),
    ).toBe('06:05');
  });
});
