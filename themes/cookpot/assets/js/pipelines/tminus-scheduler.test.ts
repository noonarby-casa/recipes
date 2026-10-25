import { describe, expect, it } from 'vitest';
import {
  buildMultiMealSchedule,
  extractStepsFromHtml,
  formatOffsetLabel,
  formatTotalDuration,
} from './tminus-scheduler';

describe('tminus-scheduler', () => {
  describe('extractStepsFromHtml', () => {
    it('extracts steps and duration attributes from HTML instructions', () => {
      const html = `
        <ol>
          <li>Chop the onions and carrots.</li>
          <li>Sauté in skillet for <span class="recipe-timer" data-duration="5 minutes">5 mins</span> until soft.</li>
          <li>Simmer covered for <span class="recipe-timer" data-duration="20-25 mins">20-25 mins</span>.</li>
        </ol>
      `;
      const steps = extractStepsFromHtml(html);
      expect(steps).toHaveLength(3);
      expect(steps[0]?.stepIndex).toBe(1);
      expect(steps[0]?.durationAttr).toBeUndefined();
      expect(steps[0]?.text).toContain('Chop the onions');

      expect(steps[1]?.stepIndex).toBe(2);
      expect(steps[1]?.durationAttr).toBe('5 minutes');

      expect(steps[2]?.stepIndex).toBe(3);
      expect(steps[2]?.durationAttr).toBe('20-25 mins');
    });

    it('returns empty array on empty input', () => {
      expect(extractStepsFromHtml('')).toEqual([]);
    });

    it('preserves Hugo shortcode HTML for inline timers and quantities', () => {
      const html = `
        <ol>
          <li>Add <span class="recipe-quantity" data-base-text="1/4 cup">1/4 cup</span> oil and bake for <span class="recipe-timer btn btn-brand" data-duration="25-30 minutes"><button class="recipe-timer-btn" type="button"><span class="timer-label">25-30 minutes</span></button></span>.</li>
        </ol>
      `;
      const steps = extractStepsFromHtml(html);
      expect(steps).toHaveLength(1);
      expect(steps[0]?.durationAttr).toBe('25-30 minutes');
      expect(steps[0]?.html).toContain('class="recipe-quantity"');
      expect(steps[0]?.html).toContain('data-duration="25-30 minutes"');
    });
  });

  describe('formatOffsetLabel & formatTotalDuration', () => {
    it('formats offset labels cleanly', () => {
      expect(formatOffsetLabel(0)).toBe('T - 0m');
      expect(formatOffsetLabel(30)).toBe('T - 30s');
      expect(formatOffsetLabel(120)).toBe('T - 2m');
      expect(formatOffsetLabel(1500)).toBe('T - 25m');
      expect(formatOffsetLabel(3600)).toBe('T - 1h');
      expect(formatOffsetLabel(4500)).toBe('T - 1h 15m');
    });

    it('formats total duration cleanly', () => {
      expect(formatTotalDuration(0)).toBe('0 mins');
      expect(formatTotalDuration(1200)).toBe('20 mins');
      expect(formatTotalDuration(3600)).toBe('1 hr');
      expect(formatTotalDuration(5400)).toBe('1 hr 30 mins');
    });
  });

  describe('buildMultiMealSchedule', () => {
    it('returns empty schedule if no recipes provided', () => {
      const schedule = buildMultiMealSchedule([]);
      expect(schedule.totalSeconds).toBe(0);
      expect(schedule.steps).toEqual([]);
    });

    it('correctly sequences a single recipe backwards from T-0', () => {
      const schedule = buildMultiMealSchedule([
        {
          id: 'dish-1',
          title: 'Salmon',
          permalink: '/salmon/',
          steps: [
            { stepIndex: 1, html: 'Season salmon', text: 'Season salmon' }, // untimed -> 120s
            {
              stepIndex: 2,
              html: 'Bake 15 min',
              text: 'Bake 15 min',
              durationAttr: '15 mins', // 900s
            },
            {
              stepIndex: 3,
              html: 'Rest 5 min',
              text: 'Rest 5 min',
              durationAttr: '5 mins', // 300s
            },
          ],
        },
      ]);

      // Total = 120 + 900 + 300 = 1320s (22 mins)
      expect(schedule.totalSeconds).toBe(1320);
      expect(schedule.totalTimeLabel).toBe('22 mins');
      expect(schedule.steps).toHaveLength(3);

      // Step 1: starts at T-1320s, ends at T-1200s
      expect(schedule.steps[0]?.stepIndex).toBe(1);
      expect(schedule.steps[0]?.recipePermalink).toBe('/salmon/');
      expect(schedule.steps[0]?.startOffsetSeconds).toBe(1320);
      expect(schedule.steps[0]?.endOffsetSeconds).toBe(1200);
      expect(schedule.steps[0]?.tMinusLabel).toBe('T - 22m');

      // Step 2: starts at T-1200s, ends at T-300s
      expect(schedule.steps[1]?.stepIndex).toBe(2);
      expect(schedule.steps[1]?.startOffsetSeconds).toBe(1200);
      expect(schedule.steps[1]?.endOffsetSeconds).toBe(300);
      expect(schedule.steps[1]?.tMinusLabel).toBe('T - 20m');

      // Step 3: starts at T-300s, ends at T-0s
      expect(schedule.steps[2]?.stepIndex).toBe(3);
      expect(schedule.steps[2]?.startOffsetSeconds).toBe(300);
      expect(schedule.steps[2]?.endOffsetSeconds).toBe(0);
      expect(schedule.steps[2]?.tMinusLabel).toBe('T - 5m');
    });

    it('interleaves multiple dishes chronologically so all finish at T-0', () => {
      // Dish A: Roast Chicken (Total = 2 min prep + 40 min roast + 8 min rest = 50 min = 3000s)
      // Dish B: Steamed Veggies (Total = 2 min prep + 6 min steam = 8 min = 480s)
      const schedule = buildMultiMealSchedule([
        {
          id: 'chicken',
          title: 'Roast Chicken',
          steps: [
            { stepIndex: 1, html: 'Season chicken', text: 'Season chicken' }, // 120s
            {
              stepIndex: 2,
              html: 'Roast',
              text: 'Roast',
              durationAttr: '40 mins', // 2400s
            },
            {
              stepIndex: 3,
              html: 'Rest',
              text: 'Rest',
              durationAttr: '8 mins', // 480s
            },
          ],
        },
        {
          id: 'veggies',
          title: 'Steamed Veggies',
          steps: [
            { stepIndex: 1, html: 'Chop broccoli', text: 'Chop broccoli' }, // 120s
            {
              stepIndex: 2,
              html: 'Steam in basket',
              text: 'Steam in basket',
              durationAttr: '6 mins', // 360s
            },
          ],
        },
      ]);

      // Total duration should equal Dish A (longest dish) = 3000s (50 mins)
      expect(schedule.totalSeconds).toBe(3000);
      expect(schedule.totalTimeLabel).toBe('50 mins');
      expect(schedule.steps).toHaveLength(5);

      // Verify chronological interleaving order:
      // 1. Chicken Step 1: starts at T - 50m (3000s)
      expect(schedule.steps[0]?.recipeId).toBe('chicken');
      expect(schedule.steps[0]?.stepIndex).toBe(1);
      expect(schedule.steps[0]?.tMinusLabel).toBe('T - 50m');

      // 2. Chicken Step 2 (Roast): starts at T - 48m (2880s)
      expect(schedule.steps[1]?.recipeId).toBe('chicken');
      expect(schedule.steps[1]?.stepIndex).toBe(2);
      expect(schedule.steps[1]?.tMinusLabel).toBe('T - 48m');

      // 3. Chicken Step 3 (Rest): starts at T - 8m (480s)
      //    Veggies Step 1 (Chop): starts at T - 8m (480s) -> tied start offset!
      // Sorted alphabetically by title ('Roast Chicken' vs 'Steamed Veggies')
      expect(schedule.steps[2]?.recipeId).toBe('chicken');
      expect(schedule.steps[2]?.stepIndex).toBe(3);
      expect(schedule.steps[2]?.tMinusLabel).toBe('T - 8m');

      expect(schedule.steps[3]?.recipeId).toBe('veggies');
      expect(schedule.steps[3]?.stepIndex).toBe(1);
      expect(schedule.steps[3]?.tMinusLabel).toBe('T - 8m');

      // 5. Veggies Step 2 (Steam): starts at T - 6m (360s)
      expect(schedule.steps[4]?.recipeId).toBe('veggies');
      expect(schedule.steps[4]?.stepIndex).toBe(2);
      expect(schedule.steps[4]?.tMinusLabel).toBe('T - 6m');
    });
  });
});
