import { parseDuration } from '../utils/timer';

/** Default duration assigned to recipe steps that do not specify a timer (120 seconds = 2 min). */
export const DEFAULT_UNTIMED_STEP_SECONDS = 120;

export interface RawStep {
  stepIndex: number;
  html: string;
  text: string;
  durationAttr?: string;
}

export interface RecipeForScheduling {
  id: string;
  title: string;
  permalink?: string;
  color?: string;
  steps: RawStep[];
}

export interface ScheduledStep {
  id: string; // Unique id for check-off state (e.g. 'recipeId-stepIndex')
  recipeId: string;
  recipeTitle: string;
  recipePermalink?: string;
  recipeColor?: string;
  stepIndex: number;
  html: string;
  text: string;
  durationSeconds: number;
  timerLabel?: string;
  /** Seconds before target finish (T-0) when this step begins. (e.g. 1620 = starts 27 mins before T-0). */
  startOffsetSeconds: number;
  /** Seconds before target finish (T-0) when this step ends. */
  endOffsetSeconds: number;
  /** Formatted T-minus display string, e.g. "T - 27m" or "T - 45s". */
  tMinusLabel: string;
}

export interface MultiMealSchedule {
  totalSeconds: number;
  totalTimeLabel: string;
  steps: ScheduledStep[];
  recipeTotals: Record<string, { durationSeconds: number; label: string }>;
}

/**
 * Extracts individual steps from Hugo-rendered recipe instructions HTML.
 * Parses <li> elements and locates embedded .recipe-timer duration attributes.
 */
export function extractStepsFromHtml(instructionsHtml: string): RawStep[] {
  if (!instructionsHtml || !instructionsHtml.trim()) {
    return [];
  }

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(instructionsHtml, 'text/html');
    const lis = doc.querySelectorAll('li');
    if (lis.length > 0) {
      return Array.from(lis).map((li, index) => {
        const timerEl = li.querySelector('.recipe-timer');
        const durationAttr =
          timerEl?.getAttribute('data-duration') ?? undefined;
        return {
          stepIndex: index + 1,
          html: li.innerHTML,
          text: li.textContent?.trim() ?? '',
          durationAttr,
        };
      });
    }
  }

  // Fallback for Node / headless test environments
  const liMatches = [
    ...instructionsHtml.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi),
  ];
  return liMatches.map((m, index) => {
    const content = m[1] ?? '';
    const timerMatch = content.match(/data-duration=["']([^"']+)["']/i);
    const text = content
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      stepIndex: index + 1,
      html: content,
      text,
      durationAttr: timerMatch ? timerMatch[1] : undefined,
    };
  });
}

/** Formats seconds into a compact human label like "25m", "1h 15m", or "45s". */
export function formatOffsetLabel(seconds: number): string {
  if (seconds <= 0) {
    return 'T - 0m';
  }
  const hours = Math.floor(seconds / 3600);
  const remainingMins = Math.floor((seconds % 3600) / 60);
  const remainingSecs = seconds % 60;

  if (hours > 0) {
    return remainingMins > 0
      ? `T - ${hours}h ${remainingMins}m`
      : `T - ${hours}h`;
  }
  if (remainingMins > 0) {
    return `T - ${remainingMins}m`;
  }
  return `T - ${remainingSecs}s`;
}

/** Formats a total duration into human text like "45 mins" or "1 hr 30 mins". */
export function formatTotalDuration(seconds: number): string {
  if (seconds <= 0) {
    return '0 mins';
  }
  const hours = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);

  if (hours > 0) {
    return mins > 0 ? `${hours} hr ${mins} mins` : `${hours} hr`;
  }
  return `${mins} mins`;
}

/**
 * Computes the T-Minus schedule for multiple recipes.
 * Steps are sequenced backwards from T-0 (target meal serving time) and
 * interleaved in chronological order from earliest start time to T-0.
 */
export function buildMultiMealSchedule(
  recipes: RecipeForScheduling[],
  defaultUntimedSeconds = DEFAULT_UNTIMED_STEP_SECONDS,
): MultiMealSchedule {
  if (!recipes || recipes.length === 0) {
    return {
      totalSeconds: 0,
      totalTimeLabel: '0 mins',
      steps: [],
      recipeTotals: {},
    };
  }

  const recipeTotals: Record<
    string,
    { durationSeconds: number; label: string }
  > = {};
  const allScheduledSteps: ScheduledStep[] = [];

  for (const recipe of recipes) {
    let recipeDuration = 0;
    const stepDurations: number[] = [];

    // 1. Calculate duration for each step in this recipe
    for (const step of recipe.steps) {
      let dur = defaultUntimedSeconds;
      if (step.durationAttr) {
        const parsed = parseDuration(step.durationAttr);
        if (parsed && parsed.maxSeconds > 0) {
          dur = parsed.maxSeconds;
        }
      }
      stepDurations.push(dur);
      recipeDuration += dur;
    }

    recipeTotals[recipe.id] = {
      durationSeconds: recipeDuration,
      label: formatTotalDuration(recipeDuration),
    };

    // 2. Work backwards from T-0 to compute start and end offsets for each step
    let currentEndOffset = recipeDuration;
    for (let i = 0; i < recipe.steps.length; i++) {
      const step = recipe.steps[i];
      if (!step) {
        continue;
      }
      const dur = stepDurations[i] ?? defaultUntimedSeconds;
      const startOffset = currentEndOffset;
      const endOffset = currentEndOffset - dur;

      allScheduledSteps.push({
        id: `${recipe.id}-step-${step.stepIndex}`,
        recipeId: recipe.id,
        recipeTitle: recipe.title,
        recipePermalink: recipe.permalink,
        recipeColor: recipe.color,
        stepIndex: step.stepIndex,
        html: step.html,
        text: step.text,
        durationSeconds: dur,
        timerLabel: step.durationAttr,
        startOffsetSeconds: startOffset,
        endOffsetSeconds: endOffset,
        tMinusLabel: formatOffsetLabel(startOffset),
      });

      currentEndOffset = endOffset;
    }
  }

  // 3. Find the maximum duration across all recipes to determine the overall session start
  let maxDuration = 0;
  for (const r of Object.values(recipeTotals)) {
    if (r.durationSeconds > maxDuration) {
      maxDuration = r.durationSeconds;
    }
  }

  // 4. Sort steps chronologically by startOffsetSeconds in descending order
  // (e.g. 1800s before T-0 comes before 600s before T-0).
  // Ties broken by recipe title and stepIndex.
  allScheduledSteps.sort((a, b) => {
    if (b.startOffsetSeconds !== a.startOffsetSeconds) {
      return b.startOffsetSeconds - a.startOffsetSeconds;
    }
    if (a.recipeTitle !== b.recipeTitle) {
      return a.recipeTitle.localeCompare(b.recipeTitle);
    }
    return a.stepIndex - b.stepIndex;
  });

  return {
    totalSeconds: maxDuration,
    totalTimeLabel: formatTotalDuration(maxDuration),
    steps: allScheduledSteps,
    recipeTotals,
  };
}
