<script lang="ts">
  import { mount, onMount, unmount } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import {
    getCalendarLedgerFromStorage,
    plannerStore,
  } from '../../stores/planner';
  import { recipesStore } from '../../stores/recipes';
  import { timersStore } from '../../stores/timers';
  import { scrollable } from '../../actions/scrollable';
  import { formatItemQuantity } from '../../units';
  import {
    buildCookUrl,
    formatMsToTimeInput,
    isValidTimeParam,
    parseTimeParamToMs,
  } from '../../utils/urlSync';
  import {
    buildMultiMealSchedule,
    extractStepsFromHtml,
    type MultiMealSchedule,
  } from '../../pipelines/tminus-scheduler';
  import ToggleGroup, { type Option } from '../primitives/ToggleGroup.svelte';
  import CookPairingButton from '../domain/CookPairingButton.svelte';
  import InlineTimer from '../domain/InlineTimer.svelte';
  import type { Recipe, IngredientInput } from '../../types';

  interface MultiRecipeData extends Recipe {
    instructionsHtml?: string;
    categorizedIngredients?: { category?: string; items: (string | IngredientInput)[] }[];
  }

  const DISH_COLORS = [
    { bg: 'rgba(2, 132, 199, 0.12)', border: '#0284c7', text: '#0284c7' },
    { bg: 'rgba(16, 185, 129, 0.12)', border: '#10b981', text: '#10b981' },
    { bg: 'rgba(245, 158, 11, 0.12)', border: '#f59e0b', text: '#d97706' },
    { bg: 'rgba(139, 92, 246, 0.12)', border: '#8b5cf6', text: '#7c3aed' },
    { bg: 'rgba(236, 72, 153, 0.12)', border: '#ec4899', text: '#db2777' },
  ];

  let isLoading = $state(true);
  let catalog = $state<MultiRecipeData[]>([]);
  let activeRecipes = $state<MultiRecipeData[]>([]);
  let activeMobileTab = $state<'timeline' | 'ingredients'>('timeline');
  let customReadyAt = $state<string | null>(null);
  let anchoredFinishMs = $state<number | null>(null);
  let anchorSnapshotNowMs = $state<number>(Date.now());
  let lastTimerStatusSignature = '';
  const recipeColorIndices = new SvelteMap<string, number>();
  let nextFallbackColorIndex = 0;
  const checkedSteps = new SvelteSet<string>();
  const checkedIngredients = new SvelteSet<string>();

  function assignRecipeColor(permalink: string): void {
    if (recipeColorIndices.has(permalink)) {
      return;
    }
    const usedIndices = new Set(
      activeRecipes
        .map((r) => recipeColorIndices.get(r.permalink))
        .filter((idx): idx is number => idx !== undefined),
    );
    let chosenIndex: number | undefined;
    for (let i = 0; i < DISH_COLORS.length; i++) {
      if (!usedIndices.has(i)) {
        chosenIndex = i;
        break;
      }
    }
    if (chosenIndex === undefined) {
      chosenIndex = nextFallbackColorIndex % DISH_COLORS.length;
      nextFallbackColorIndex++;
    }
    recipeColorIndices.set(permalink, chosenIndex);
  }

  function getRecipeColor(permalink: string) {
    const colorIndex = recipeColorIndices.get(permalink) ?? 0;
    return DISH_COLORS[colorIndex % DISH_COLORS.length];
  }

  let activeRecipeColors = $derived.by(() => {
    const map: Record<string, { bg: string; border: string; text: string }> = {};
    for (const recipe of activeRecipes) {
      const color = getRecipeColor(recipe.permalink);
      if (color) {
        map[recipe.permalink] = color;
      }
    }
    return map;
  });

  const mobileTabOptions: Option[] = [
    { id: 'timeline', label: 'Timeline' },
    { id: 'ingredients', label: 'Ingredients' },
  ];

  // Helper to normalize URLs
  function norm(p: string): string {
    return p.replace(/\/+$/, '').replace(/^\/+/, '');
  }

  onMount(async () => {
    try {
      const res = await fetch('/multi.json');
      if (res.ok) {
        catalog = await res.json();
        // Also populate recipesStore if empty
        if ($recipesStore.length === 0) {
          recipesStore.set(catalog);
        }
      }
    } catch (err) {
      console.error('Failed to load multi.json catalog:', err);
    } finally {
      isLoading = false;
    }

    resolveActiveRecipes();
  });

  function resolveActiveRecipes() {
    const urlParams = new URLSearchParams(window.location.search);
    const dateParam = urlParams.get('date');
    const recipesParam = urlParams.get('recipes');
    const atParam = urlParams.get('at');

    anchorSnapshotNowMs = Date.now();
    customReadyAt = atParam && isValidTimeParam(atParam) ? atParam : null;
    anchoredFinishMs = null;

    let matched: MultiRecipeData[] = [];

    if (recipesParam) {
      const slugs = recipesParam
        .split(',')
        .map((s) => norm(decodeURIComponent(s).trim()))
        .filter(Boolean);

      for (const slug of slugs) {
        const found = catalog.find(
          (r) => norm(r.permalink) === slug || norm(r.shortId ?? '') === slug,
        );
        if (found && !matched.some((m) => m.permalink === found.permalink)) {
          matched.push(found);
        }
      }
    } else if (dateParam) {
      let planItems = $plannerStore.plan.filter(
        (p) => (p.date || p.day) === dateParam,
      );
      if (planItems.length === 0) {
        const ledger = getCalendarLedgerFromStorage();
        planItems = ledger[dateParam] ?? [];
      }
      for (const item of planItems) {
        const itemPermalink = item.permalink;
        if (itemPermalink) {
          const found = catalog.find(
            (r) => norm(r.permalink) === norm(itemPermalink),
          );
          if (found && !matched.some((m) => m.permalink === found.permalink)) {
            matched.push(found);
          }
        }
      }
    }

    // Default fallback: if nothing specified or found, pick first 2 catalog dishes
    if (matched.length === 0 && catalog.length >= 2) {
      const first = catalog[0];
      const second = catalog[1];
      if (first && second) {
        matched = [first, second];
      }
    }

    activeRecipes = [];
    for (const recipe of matched) {
      assignRecipeColor(recipe.permalink);
      activeRecipes = [...activeRecipes, recipe];
    }

    if (activeRecipes.length > 0) {
      syncUrl();
    }
  }

  function removeRecipe(permalink: string) {
    if (activeRecipes.length <= 1) {
      return;
    }
    activeRecipes = activeRecipes.filter((r) => r.permalink !== permalink);
    recipeColorIndices.delete(permalink);
    if (customReadyAt === null) {
      anchorSnapshotNowMs = Date.now();
      anchoredFinishMs = null;
    }
    syncUrl();
  }

  function addRecipe(permalink: string) {
    const found = catalog.find((r) => norm(r.permalink) === norm(permalink));
    if (found && !activeRecipes.some((r) => r.permalink === found.permalink)) {
      assignRecipeColor(found.permalink);
      activeRecipes = [...activeRecipes, found];
      if (customReadyAt === null) {
        anchorSnapshotNowMs = Date.now();
        anchoredFinishMs = null;
      }
      syncUrl();
    }
  }

  function syncUrl() {
    const cookUrl = buildCookUrl(
      activeRecipes.map((r) => r.permalink),
      catalog,
      customReadyAt,
    );
    window.history.replaceState({}, '', cookUrl);
  }

  function handleReadyAtChange(e: Event) {
    const value = (e.currentTarget as HTMLInputElement).value.trim();
    if (!value) {
      resetReadyAt();
      return;
    }
    if (isValidTimeParam(value)) {
      anchorSnapshotNowMs = Date.now();
      customReadyAt = value;
      syncUrl();
    }
  }

  function resetReadyAt() {
    anchorSnapshotNowMs = Date.now();
    customReadyAt = null;
    anchoredFinishMs = null;
    syncUrl();
  }

  // Derive schedule
  let schedule: MultiMealSchedule = $derived.by(() => {
    const schedulingInput = activeRecipes.map((r, index) => {
      const color = getRecipeColor(r.permalink);
      const steps = extractStepsFromHtml(r.instructionsHtml || '');
      return {
        id: r.shortId || `recipe-${index}`,
        title: r.title,
        permalink: r.permalink,
        color: color?.border,
        steps,
      };
    });

    return buildMultiMealSchedule(schedulingInput);
  });

  function formatClockTime(ms: number): string {
    return new Date(ms).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  // Re-anchor unpinned finish time whenever a step timer starts, pauses, resumes, or stops
  $effect(() => {
    const steps = schedule.steps;
    const timers = $timersStore.list;
    const relevantTimers = timers.filter((t) =>
      steps.some(
        (s) =>
          (s.recipePermalink || s.recipeId) === t.recipeUrl &&
          s.stepIndex === Math.floor(t.timerIndex / 100),
      ),
    );
    const signature = relevantTimers
      .map((t) => `${t.recipeUrl}:${t.timerIndex}:${t.status}`)
      .sort()
      .join('|');

    if (signature === lastTimerStatusSignature) {
      return;
    }
    const hadPrevious = lastTimerStatusSignature !== '';
    lastTimerStatusSignature = signature;

    if (!hadPrevious && relevantTimers.length === 0) {
      return;
    }
    if (customReadyAt !== null || schedule.totalSeconds <= 0) {
      return;
    }

    const nowMs = Date.now();
    anchorSnapshotNowMs = nowMs;

    if (relevantTimers.length === 0) {
      anchoredFinishMs = nowMs + schedule.totalSeconds * 1000;
      return;
    }

    let maxImpliedFinishMs = 0;
    for (const timer of relevantTimers) {
      const step = steps.find(
        (s) =>
          (s.recipePermalink || s.recipeId) === timer.recipeUrl &&
          s.stepIndex === Math.floor(timer.timerIndex / 100),
      );
      if (!step) {
        continue;
      }
      const elapsed =
        timer.elapsedBeforeStart +
        (timer.status === 'running' && timer.startedAt !== null
          ? Math.max(0, Math.floor((nowMs - timer.startedAt) / 1000))
          : 0);
      const timerRemaining = Math.max(0, timer.maxSeconds - elapsed);
      const impliedFinishMs =
        nowMs + (timerRemaining + step.endOffsetSeconds) * 1000;
      if (impliedFinishMs > maxImpliedFinishMs) {
        maxImpliedFinishMs = impliedFinishMs;
      }
    }

    if (maxImpliedFinishMs > 0) {
      anchoredFinishMs = maxImpliedFinishMs;
    }
  });

  let targetFinishMs = $derived.by(() => {
    if (schedule.totalSeconds <= 0) {
      return null;
    }
    if (customReadyAt !== null) {
      const parsed = parseTimeParamToMs(customReadyAt, anchorSnapshotNowMs);
      if (parsed !== null) {
        return parsed;
      }
    }
    if (anchoredFinishMs !== null) {
      return anchoredFinishMs;
    }
    return anchorSnapshotNowMs + schedule.totalSeconds * 1000;
  });

  let readyAtInputValue = $derived(
    customReadyAt ??
      (targetFinishMs !== null ? formatMsToTimeInput(targetFinishMs) : ''),
  );

  let pastStartLabel = $derived.by(() => {
    if (targetFinishMs === null || schedule.totalSeconds <= 0) {
      return '';
    }
    const startMs = targetFinishMs - schedule.totalSeconds * 1000;
    const minsAgo = Math.floor((anchorSnapshotNowMs - startMs) / 60000);
    if (minsAgo < 1) {
      return '';
    }
    const hrs = Math.floor(minsAgo / 60);
    const rem = minsAgo % 60;
    if (hrs > 0) {
      return rem > 0 ? `Starts ${hrs}h ${rem}m ago` : `Starts ${hrs}h ago`;
    }
    return `Starts ${minsAgo}m ago`;
  });

  function toggleStepChecked(stepId: string) {
    if (checkedSteps.has(stepId)) {
      checkedSteps.delete(stepId);
    } else {
      checkedSteps.add(stepId);
    }
  }

  function toggleIngredientChecked(ingKey: string) {
    if (checkedIngredients.has(ingKey)) {
      checkedIngredients.delete(ingKey);
    } else {
      checkedIngredients.add(ingKey);
    }
  }

  function hydrateTimers(
    node: HTMLElement,
    params: { recipeTitle: string; recipeUrl: string; stepIndex: number },
  ) {
    const mounted: Record<string, unknown>[] = [];
    const timerEls = node.querySelectorAll<HTMLElement>('.recipe-timer');

    timerEls.forEach((el, localIndex) => {
      const duration = el.dataset['duration'] ?? '';
      if (!duration) {
        return;
      }
      el.innerHTML = '';
      const instance = mount(InlineTimer, {
        target: el,
        props: {
          duration,
          index: params.stepIndex * 100 + localIndex,
          target: el,
          recipeTitle: params.recipeTitle,
          recipeUrl: params.recipeUrl,
        },
      });
      mounted.push(instance);
    });

    return {
      destroy() {
        mounted.forEach((inst) => {
          void unmount(inst);
        });
      },
    };
  }
</script>

<div class="multi-meal-dashboard">
  <!-- Header: strict ~90px height and card styling matching recipe-single.css -->
  <div class="recipe-header cook-header">
    <div class="cook-header-left">
      <div class="cook-title-row">
        <h1 class="cook-title">Multi-Meal Cooking</h1>
      </div>
      <div class="cook-meta-row">
        {#if schedule.totalSeconds > 0}
          <span class="cook-meta-badge total-time">⏱️ {schedule.totalTimeLabel}</span>
          <label
            class="cook-meta-badge finish-time"
            class:is-pinned={customReadyAt !== null}
          >
            <span class="finish-time-prefix">Ready at</span>
            <input
              type="time"
              class="ready-at-input"
              aria-label="Target ready at time"
              value={readyAtInputValue}
              onchange={handleReadyAtChange}
            />
            {#if customReadyAt !== null}
              <button
                type="button"
                class="ready-at-reset-btn"
                onclick={resetReadyAt}
                title="Reset to automatic ready time"
                aria-label="Reset ready time"
              >
                ×
              </button>
            {/if}
          </label>
          {#if pastStartLabel}
            <span class="cook-meta-badge start-warning" role="status">
              ⚠️ {pastStartLabel}
            </span>
          {/if}
        {/if}
      </div>
    </div>

    <div class="cook-header-right">
      <div class="dish-chips-shelf">
        {#each activeRecipes as recipe (recipe.permalink)}
          {@const color = getRecipeColor(recipe.permalink)}
          {@const thumbUrl =
            recipe.image90 ||
            recipe.image130 ||
            recipe.image180 ||
            recipe.image260 ||
            '/icon-600.png'}
          <div
            class="dish-chip"
            style="--chip-bg: {color?.bg}; --chip-border: {color?.border}; --chip-color: {color?.text};"
          >
            <img
              class="dish-chip-img"
              src={thumbUrl}
              alt={recipe.title}
              onerror={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/icon-600.png';
              }}
            />
            <span class="dish-chip-title" title={recipe.title}>{recipe.title}</span>
            {#if activeRecipes.length > 1}
              <button
                type="button"
                class="dish-chip-remove"
                onclick={() => removeRecipe(recipe.permalink)}
                title="Remove {recipe.title} from cook session"
                aria-label="Remove {recipe.title}"
              >
                ×
              </button>
            {/if}
          </div>
        {/each}

        <!-- Add Dish Trigger -->
        <CookPairingButton
          buttonText="+ Add Dish"
          variant="chip"
          onSelect={addRecipe}
          highlightedRecipes={activeRecipeColors}
        />
      </div>
    </div>
  </div>

  <!-- Mobile Segmented View Switcher (<= 768px) -->
  <div class="cook-mobile-toggle">
    <ToggleGroup
      options={mobileTabOptions}
      selectedId={activeMobileTab}
      onChange={(id) => (activeMobileTab = id as 'timeline' | 'ingredients')}
      fullWidth={true}
    />
  </div>

  <!-- Main 2-Column Split Body -->
  {#if isLoading}
    <div class="cook-loading-state">
      <p>Loading recipes and instructions...</p>
    </div>
  {:else if activeRecipes.length === 0}
    <div class="cook-empty-state">
      <h2>No Recipes Selected</h2>
      <p>Select at least one recipe to begin cooking.</p>
      <CookPairingButton buttonText="Select Recipes" variant="header" onSelect={addRecipe} />
    </div>
  {:else}
    <div class="recipe-container cook-container">
      <!-- Left Column: Combined Ingredients List -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <section
        class="ingredients-column cook-ingredients-column scrollable-area"
        class:mobile-hidden={activeMobileTab !== 'ingredients'}
        tabindex="0"
        aria-label="Combined Ingredients List"
        use:scrollable
      >
        <div class="column-titlebar">
          <h2 class="cook-column-heading">Ingredients</h2>
          <span class="ingredients-count-badge">
            {activeRecipes.length} {activeRecipes.length === 1 ? 'dish' : 'dishes'}
          </span>
        </div>

        <div class="recipe-ingredients-list compound-list">
          {#each activeRecipes as recipe (recipe.permalink)}
            {@const color = getRecipeColor(recipe.permalink)}
            <div class="dish-ingredients-group">
              <h3
                class="ingredient-category compound-list-header dish-group-header"
                style="color: {color?.text}; border-left: 3px solid {color?.border}; padding-left: 8px;"
              >
                {recipe.title} ({recipe.servings} servings)
              </h3>

              <ul class="recipe-ingredients-sublist compound-list-items">
                {#each recipe.ingredients as rawIng, i}
                  {@const ingObj = typeof rawIng === 'string' ? { item: rawIng } : rawIng}
                  {@const formatted = formatItemQuantity(
                    ingObj.qty !== undefined ? (Array.isArray(ingObj.qty) ? ingObj.qty[0] : ingObj.qty) : null,
                    ingObj.unit ?? '',
                    ingObj.item,
                    true
                  )}
                  {@const ingKey = `${recipe.permalink}-${i}`}
                  {@const isChecked = checkedIngredients.has(ingKey)}

                  <li class="cook-ingredient-item">
                    <button
                      type="button"
                      class="cook-ingredient-btn"
                      class:is-checked={isChecked}
                      onclick={() => toggleIngredientChecked(ingKey)}
                      aria-pressed={isChecked}
                    >
                      <span class="custom-checkbox" aria-hidden="true">
                        {isChecked ? '✓' : ''}
                      </span>
                      <span class="ingredient-text">
                        {#if formatted.qtyStr}
                          <strong class="recipe-quantity">{formatted.qtyStr}</strong>{' '}
                        {/if}
                        {ingObj.desc ? `${ingObj.desc} ` : ''}{formatted.itemStr}{ingObj.prep ? `, ${ingObj.prep}` : ''}
                      </span>
                    </button>
                  </li>
                {/each}
              </ul>
            </div>
          {/each}
        </div>
      </section>

      <!-- Right Column: Interleaved T-Minus Timeline -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <section
        class="instructions-column cook-instructions-column scrollable-area"
        class:mobile-hidden={activeMobileTab !== 'timeline'}
        tabindex="0"
        aria-label="Coordinated Cooking Timeline"
        use:scrollable
      >
        <div class="column-titlebar">
          <h2 class="cook-column-heading">Cooking Timeline</h2>
          <span class="timeline-step-count">{schedule.steps.length} total steps</span>
        </div>

        <div class="tminus-timeline-feed">
          {#each schedule.steps as step (step.id)}
            {@const isStepChecked = checkedSteps.has(step.id)}

            <article
              class="timeline-step-card"
              class:step-completed={isStepChecked}
              style="--dish-accent: {step.recipeColor || '#0284c7'};"
            >
              <div class="step-card-header">
                <div class="step-badges-group">
                  <span class="tminus-badge">{step.tMinusLabel}</span>
                  {#if targetFinishMs !== null}
                    <span class="step-clock-badge">
                      {formatClockTime(targetFinishMs - step.startOffsetSeconds * 1000)}
                    </span>
                  {/if}
                  <span
                    class="step-dish-chip"
                    style="border-color: {step.recipeColor}; color: {step.recipeColor};"
                  >
                    {step.recipeTitle} · Step {step.stepIndex}
                  </span>
                </div>

                <button
                  type="button"
                  class="step-check-btn"
                  onclick={() => toggleStepChecked(step.id)}
                  title={isStepChecked ? 'Mark step incomplete' : 'Mark step done'}
                  aria-label="Mark step {step.stepIndex} complete"
                >
                  <span class="step-checkbox-box">{isStepChecked ? '✓' : ''}</span>
                </button>
              </div>

              <div class="step-card-body">
                <div
                  class="step-instruction-text"
                  use:hydrateTimers={{
                    recipeTitle: step.recipeTitle,
                    recipeUrl: step.recipePermalink || step.recipeId,
                    stepIndex: step.stepIndex,
                  }}
                >
                  {@html step.html}
                </div>
              </div>
            </article>
          {/each}

          <div class="timeline-finish-card">
            <span class="finish-icon">🍽️</span>
            <h3>Meal Ready!</h3>
            <p>
              All dishes finish concurrently at T - 0m{targetFinishMs !== null
                ? ` (${formatClockTime(targetFinishMs)})`
                : ''}.
            </p>
          </div>
        </div>
      </section>
    </div>
  {/if}
</div>

<style>
  .multi-meal-dashboard {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    width: 100%;
  }

  /* Header strictly matching ~90px height and single recipe card shape */
  .cook-header {
    align-items: center;
    background: var(--card-bg, #ffffff);
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    border-radius: 12px;
    box-shadow: var(--card-shadow, 0 2px 8px rgba(0, 0, 0, 0.04));
    display: flex;
    flex-direction: row;
    flex-shrink: 0;
    gap: 1.25rem;
    justify-content: space-between;
    margin-bottom: 0.75rem;
    min-height: 80px;
    padding: 0.65rem 1rem;
    transition: all 0.2s ease;
  }

  .cook-header-left {
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    gap: 0.35rem;
    justify-content: center;
  }

  .cook-title-row {
    align-items: center;
    display: flex;
    gap: 0.75rem;
  }

  .cook-title {
    color: var(--text-title, #0f172a);
    font-size: 1.25rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.2;
    margin: 0;
  }

  .cook-meta-row {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .cook-meta-badge {
    align-items: center;
    background: var(--font-controls-bg, rgba(0, 0, 0, 0.04));
    border-radius: 6px;
    color: var(--text-muted, #64748b);
    display: inline-flex;
    font-size: 0.75rem;
    font-weight: 600;
    gap: 0.3rem;
    padding: 2px 8px;
  }

  .cook-meta-badge.total-time {
    color: var(--noonblue, #005ec4);
  }

  .cook-meta-badge.finish-time {
    border: 1px solid transparent;
    cursor: pointer;
    transition: border-color 0.2s ease;
  }

  .cook-meta-badge.finish-time:hover,
  .cook-meta-badge.finish-time:focus-within {
    border-color: var(--noonblue-border-light, rgba(0, 128, 216, 0.35));
  }

  .cook-meta-badge.finish-time.is-pinned {
    background: var(--noonblue-bg-light, rgba(0, 128, 216, 0.08));
    border-color: var(--noonblue-border-light, rgba(0, 128, 216, 0.35));
    color: var(--noonblue, #005ec4);
  }

  .finish-time-prefix {
    white-space: nowrap;
  }

  .ready-at-input {
    background: transparent;
    border: none;
    color: inherit;
    cursor: pointer;
    font-family: inherit;
    font-size: 0.75rem;
    font-weight: 700;
    padding: 0;
  }

  .ready-at-input:focus {
    outline: none;
  }

  .ready-at-reset-btn {
    background: transparent;
    border: none;
    color: inherit;
    cursor: pointer;
    font-size: 0.9rem;
    line-height: 1;
    opacity: 0.75;
    padding: 0 2px;
  }

  .ready-at-reset-btn:hover {
    opacity: 1;
  }

  .cook-meta-badge.start-warning {
    background: rgba(245, 158, 11, 0.14);
    color: #b45309;
  }

  .cook-header-right {
    align-items: center;
    display: flex;
    flex: 1 1 auto;
    justify-content: flex-end;
    min-width: 0;
  }

  .dish-chips-shelf {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    justify-content: flex-end;
    max-height: 96px;
    overflow-y: auto;
  }

  .dish-chip {
    align-items: center;
    background: var(--chip-bg);
    border: 1.5px solid var(--chip-border);
    border-radius: 8px;
    color: var(--text-color, #1e293b);
    display: inline-flex;
    font-size: 0.8rem;
    font-weight: 700;
    gap: 0.5rem;
    padding: 0.3rem 0.5rem 0.3rem 0.3rem;
    white-space: nowrap;
  }

  .dish-chip-img {
    background-color: var(--image-bg);
    border-radius: 4px;
    flex-shrink: 0;
    height: 32px;
    object-fit: cover;
    width: 32px;
  }

  .dish-chip-title {
    max-width: 150px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .dish-chip-remove {
    background: transparent;
    border: none;
    color: var(--chip-color);
    cursor: pointer;
    font-size: 1rem;
    line-height: 1;
    opacity: 0.75;
    padding: 0 2px;
  }

  .dish-chip-remove:hover {
    opacity: 1;
  }

  /* Mobile Toggle */
  .cook-mobile-toggle {
    display: none;
    margin-bottom: 0.75rem;
  }

  /* 2-Column Container matching single.html layout */
  .cook-container {
    margin: 0;
  }

  .cook-column-heading {
    color: var(--text-title, #0f172a);
    font-size: 1.35rem;
    font-weight: 700;
    margin: 0;
  }

  .ingredients-count-badge,
  .timeline-step-count {
    color: var(--text-muted, #64748b);
    font-size: 0.8rem;
    font-weight: 600;
  }

  .cook-ingredients-column {
    border-right: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    padding-right: 1.5rem;
  }

  .dish-ingredients-group {
    margin-bottom: 1.25rem;
  }

  .dish-group-header {
    font-size: 0.95rem;
    font-weight: 700;
    margin-bottom: 0.5rem;
  }

  .cook-ingredient-item {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .cook-ingredient-btn {
    align-items: flex-start;
    background: transparent;
    border: none;
    color: inherit;
    cursor: pointer;
    display: flex;
    font-family: inherit;
    font-size: 0.95rem;
    gap: 0.6rem;
    line-height: 1.45;
    margin-bottom: 0.45rem;
    padding: 0.25rem 0.35rem;
    text-align: left;
    transition: opacity 0.2s ease;
    width: 100%;
  }

  .cook-ingredient-btn.is-checked {
    opacity: 0.5;
    text-decoration: line-through;
  }

  .custom-checkbox {
    align-items: center;
    border: 1.5px solid var(--border-color, #cbd5e1);
    border-radius: 4px;
    color: var(--noonblue, #005ec4);
    display: inline-flex;
    flex-shrink: 0;
    font-size: 0.75rem;
    font-weight: 800;
    height: 16px;
    justify-content: center;
    margin-top: 2px;
    width: 16px;
  }

  .cook-instructions-column {
    padding-right: 1rem;
  }

  /* Timeline Cards Feed */
  .tminus-timeline-feed {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    padding-bottom: 2rem;
  }

  .timeline-step-card {
    background: var(--card-bg, #ffffff);
    border: 1px solid var(--border-subtle, rgba(0, 0, 0, 0.08));
    border-left: 4px solid var(--dish-accent);
    border-radius: 10px;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.03);
    padding: 0.85rem 1rem;
    transition: all 0.2s ease;
  }

  .timeline-step-card.step-completed {
    opacity: 0.55;
  }

  .step-card-header {
    align-items: center;
    display: flex;
    justify-content: space-between;
    margin-bottom: 0.45rem;
  }

  .step-badges-group {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .tminus-badge {
    background: var(--noonblue, #005ec4);
    border-radius: 6px;
    color: #ffffff;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    padding: 2px 7px;
  }

  .step-clock-badge {
    background: var(--font-controls-bg, rgba(0, 0, 0, 0.05));
    border-radius: 6px;
    color: var(--text-color, #1e293b);
    font-size: 0.75rem;
    font-weight: 700;
    padding: 2px 7px;
    white-space: nowrap;
  }

  .step-dish-chip {
    border: 1px solid;
    border-radius: 6px;
    font-size: 0.75rem;
    font-weight: 600;
    padding: 1px 6px;
  }

  .step-check-btn {
    background: transparent;
    border: none;
    cursor: pointer;
    padding: 2px;
  }

  .step-checkbox-box {
    align-items: center;
    border: 1.5px solid var(--border-color, #cbd5e1);
    border-radius: 4px;
    color: var(--noonblue, #005ec4);
    display: inline-flex;
    font-size: 0.8rem;
    font-weight: 800;
    height: 18px;
    justify-content: center;
    width: 18px;
  }

  .step-instruction-text {
    color: var(--text-color, #1e293b);
    font-size: 1.05rem;
    line-height: 1.55;
    margin: 0;
  }

  .timeline-finish-card {
    align-items: center;
    background: rgba(16, 185, 129, 0.08);
    border: 1.5px dashed #10b981;
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 1.5rem;
    text-align: center;
  }

  .finish-icon {
    font-size: 2rem;
    margin-bottom: 0.25rem;
  }

  .timeline-finish-card h3 {
    color: #065f46;
    margin: 0 0 0.25rem 0;
  }

  .timeline-finish-card p {
    color: #047857;
    font-size: 0.9rem;
    margin: 0;
  }

  /* Landscape Tablet & Desktop: Viewport-locked split scrolling matching single recipe page */
  @media (min-width: 768px) and (orientation: landscape), (min-width: 1024px) {
    .multi-meal-dashboard {
      flex: 1;
      height: 100%;
      min-height: 0;
      overflow: hidden;
    }

    .cook-container {
      flex: 1 1 auto;
      grid-template-columns: 1fr 2fr;
      height: 100%;
      min-height: 0;
      overflow: hidden;
    }

    .cook-ingredients-column,
    .cook-instructions-column {
      height: 100%;
      min-height: 0;
    }
  }

  /* Responsive Rules (< 768px) */
  @media (max-width: 767px) {
    .cook-header {
      align-items: stretch;
      flex-direction: column;
      gap: 0.5rem;
      min-height: auto;
    }

    .cook-header-right {
      justify-content: flex-start;
    }

    .dish-chips-shelf {
      justify-content: flex-start;
    }

    .cook-mobile-toggle {
      display: block;
    }

    .cook-container {
      grid-template-columns: 1fr;
    }

    .cook-ingredients-column {
      border-right: none;
      padding-right: 0;
    }

    .cook-instructions-column {
      padding-right: 0;
    }

    .mobile-hidden {
      display: none !important;
    }
  }
</style>
