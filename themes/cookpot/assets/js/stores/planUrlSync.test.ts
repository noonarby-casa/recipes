import { describe, expect, test } from 'vitest';
import { extractPlanQueryString, parsePlanUrlParams } from './planUrlSync';
import type { Recipe } from '../types';

const MOCK_RECIPES: Recipe[] = [
  {
    title: 'Chicken Tacos',
    permalink: '/recipes/chicken-tacos/',
    shortId: 'tacos',
    date: '2026-01-01',
    times: [],
    summary: 'Quick chicken tacos',
    servings: 4,
    tags: ['dinner'],
    ingredients: [],
  },
  {
    title: 'Pasta Marinara',
    permalink: '/recipes/pasta-marinara/',
    shortId: 'pasta',
    date: '2026-01-02',
    times: [],
    summary: 'Simple pasta marinara',
    servings: 4,
    tags: ['dinner'],
    ingredients: [],
  },
];

describe('extractPlanQueryString', () => {
  test('extracts query from full share URL', () => {
    const input =
      'https://recipes.noonarby.casa/plan/?p=2.0tacos.1pasta&d=20261228&w=5';
    expect(extractPlanQueryString(input)).toBe(
      'p=2.0tacos.1pasta&d=20261228&w=5',
    );
  });

  test('extracts query from URL embedded in chat message with trailing punctuation', () => {
    const input =
      "Here's next week's menu! (https://recipes.noonarby.casa/plan/?p=2.0tacos&d=20261228&w=5). Let me know!";
    expect(extractPlanQueryString(input)).toBe('p=2.0tacos&d=20261228&w=5');
  });

  test('extracts bare ?-prefixed and unprefixed query strings', () => {
    expect(extractPlanQueryString('?p=2.0tacos&d=20261228&w=5')).toBe(
      'p=2.0tacos&d=20261228&w=5',
    );
    expect(extractPlanQueryString('p=2.0tacos&d=20261228&w=5')).toBe(
      'p=2.0tacos&d=20261228&w=5',
    );
  });

  test('returns null for empty, garbage, or unrelated URLs', () => {
    expect(extractPlanQueryString('')).toBeNull();
    expect(extractPlanQueryString('   ')).toBeNull();
    expect(extractPlanQueryString('just some random chat text')).toBeNull();
    expect(extractPlanQueryString('https://example.com/?foo=bar')).toBeNull();
  });
});

describe('parsePlanUrlParams unresolved recipe handling', () => {
  test('skips unresolved recipe codes and increments unresolvedCount while preserving x indices', () => {
    // Index 0: unknown recipe 'deleted'
    // Index 1: valid recipe 'tacos'
    // Index 2: custom item 'c' with x metadata referencing index 2
    const xRaw = '2~2|Leftovers Night|utensils|4';
    const xEncoded = btoa(xRaw)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const query = `p=2.0deleted.1tacos.2c&x=${xEncoded}&d=20261228&w=5`;
    const result = parsePlanUrlParams(MOCK_RECIPES, query);

    expect(result.hasValidParams).toBe(true);
    expect(result.unresolvedCount).toBe(1);
    expect(result.plan).toHaveLength(2);
    expect(result.plan[0].permalink).toBe('/recipes/chicken-tacos/');
    expect(result.plan[0].date).toBe('2026-12-29');
    expect(result.plan[1].permalink).toBeUndefined();
    expect(result.plan[1].customTitle).toBe('Leftovers Night');
    expect(result.plan[1].date).toBe('2026-12-30');
  });

  test('reports unresolvedCount when all recipe codes are unknown', () => {
    const query = 'p=2.0missingA.1missingB&d=20261228&w=5';
    const result = parsePlanUrlParams(MOCK_RECIPES, query);

    expect(result.hasValidParams).toBe(true);
    expect(result.unresolvedCount).toBe(2);
    expect(result.plan).toHaveLength(0);
  });
});
