<script lang="ts">
  import Modal from '../primitives/Modal.svelte';
  import ToggleGroup, { type Option } from '../primitives/ToggleGroup.svelte';
  import { recipesStore } from '../../stores/recipes';
  import { getPlanForWindow } from '../../stores/planner';
  import {
    extractPlanQueryString,
    parsePlanUrlParams,
  } from '../../stores/planUrlSync';
  import { formatDayTitle, getDateSequence } from '../../utils/dates';
  import type { PlannedItem } from '../../types';

  export interface ParsedIncomingPlan {
    plan: PlannedItem[];
    startDate: string;
    durationDays: number;
    workWeekOnly: boolean;
    activeTab: 'edit' | 'view' | 'shop' | 'history';
    unresolvedCount: number;
  }

  interface Props {
    isOpen: boolean;
    initialIncomingPlan?: ParsedIncomingPlan | null;
    onClose: () => void;
    onApply: (
      startDate: string,
      durationDays: number,
      plan: PlannedItem[],
      mode: 'replace' | 'merge',
    ) => void;
  }

  let {
    isOpen,
    initialIncomingPlan = null,
    onClose,
    onApply,
  }: Props = $props();

  let rawInput = $state('');
  let activeMobileTab = $state<'incoming' | 'local'>('incoming');

  $effect(() => {
    if (isOpen) {
      rawInput = '';
      activeMobileTab = 'incoming';
    }
  });

  let parseResult = $derived.by<{
    incoming: ParsedIncomingPlan | null;
    error: string | null;
  }>(() => {
    if (initialIncomingPlan) {
      return { incoming: initialIncomingPlan, error: null };
    }

    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { incoming: null, error: null };
    }

    const queryStr = extractPlanQueryString(trimmed);
    if (!queryStr) {
      return {
        incoming: null,
        error: 'No meal plan link or parameters found in the pasted text.',
      };
    }

    const parsed = parsePlanUrlParams($recipesStore, queryStr);
    if (!parsed.hasValidParams) {
      return {
        incoming: null,
        error: 'Could not recognize any meal plan data in that string.',
      };
    }

    if (parsed.plan.length === 0) {
      if (parsed.unresolvedCount > 0) {
        return {
          incoming: null,
          error:
            'None of the recipes in this plan could be found in the current catalog.',
        };
      }
      return {
        incoming: null,
        error: 'This meal plan link does not contain any planned meals.',
      };
    }

    return {
      incoming: {
        plan: parsed.plan,
        startDate: parsed.startDate,
        durationDays: parsed.durationDays,
        workWeekOnly: parsed.workWeekOnly,
        activeTab: parsed.activeTab,
        unresolvedCount: parsed.unresolvedCount,
      },
      error: null,
    };
  });

  let activeIncoming = $derived(parseResult.incoming);
  let parseError = $derived(parseResult.error);

  let localMeals = $derived.by<PlannedItem[]>(() => {
    if (!activeIncoming) {
      return [];
    }
    return getPlanForWindow(
      activeIncoming.startDate,
      activeIncoming.durationDays,
    );
  });

  let hasLocalMeals = $derived(localMeals.length > 0);

  let dateRangeLabel = $derived.by(() => {
    if (!activeIncoming) {
      return '';
    }
    const seq = getDateSequence(
      activeIncoming.startDate,
      activeIncoming.durationDays,
    );
    if (seq.length === 0) {
      return '';
    }
    if (seq.length === 1) {
      return formatDayTitle(seq[0]);
    }
    return `${formatDayTitle(seq[0])} – ${formatDayTitle(seq[seq.length - 1])} (${seq.length} days)`;
  });

  interface DayGroup {
    key: string;
    label: string;
    items: { title: string; portions: number }[];
  }

  function groupMealsByDay(
    items: PlannedItem[],
    startDate: string,
    durationDays: number,
  ): DayGroup[] {
    const seq = getDateSequence(startDate, durationDays);
    const groups: DayGroup[] = [];

    const toDisplayItem = (item: PlannedItem) => {
      const rec = item.permalink
        ? $recipesStore.find((r) => r.permalink === item.permalink)
        : undefined;
      const title = rec ? rec.title : item.customTitle || 'Custom Item';
      const defaultServings = rec ? rec.servings : item.baseServings || 4;
      const portions = Math.round(item.scale * defaultServings);
      return { title, portions };
    };

    for (const dateStr of seq) {
      const dayItems = items.filter((p) => (p.date || p.day) === dateStr);
      if (dayItems.length > 0) {
        groups.push({
          key: dateStr,
          label: formatDayTitle(dateStr),
          items: dayItems.map(toDisplayItem),
        });
      }
    }

    const supplementalItems = items.filter(
      (p) => !p.date || p.date === 'supplemental',
    );
    if (supplementalItems.length > 0) {
      groups.push({
        key: 'supplemental',
        label: 'Supplemental / Extras',
        items: supplementalItems.map(toDisplayItem),
      });
    }

    return groups;
  }

  let incomingGroups = $derived.by(() => {
    if (!activeIncoming) {
      return [];
    }
    return groupMealsByDay(
      activeIncoming.plan,
      activeIncoming.startDate,
      activeIncoming.durationDays,
    );
  });

  let localGroups = $derived.by(() => {
    if (!activeIncoming || !hasLocalMeals) {
      return [];
    }
    return groupMealsByDay(
      localMeals,
      activeIncoming.startDate,
      activeIncoming.durationDays,
    );
  });

  let mobileTabOptions = $derived<Option[]>([
    {
      id: 'incoming',
      label: `Incoming (${activeIncoming ? activeIncoming.plan.length : 0})`,
    },
    {
      id: 'local',
      label: `My Draft (${localMeals.length})`,
    },
  ]);

  let modalTitle = $derived(
    initialIncomingPlan ? 'Incoming Meal Plan' : 'Import Meal Plan',
  );

  function handleCommit(mode: 'replace' | 'merge') {
    if (!activeIncoming) {
      return;
    }
    onApply(
      activeIncoming.startDate,
      activeIncoming.durationDays,
      activeIncoming.plan,
      mode,
    );
  }
</script>

<Modal
  {isOpen}
  {onClose}
  title={modalTitle}
  contentClass="import-plan-modal-content"
>
  <div class="import-plan-wrapper">
    {#if !initialIncomingPlan}
      <div class="import-input-section">
        <label class="import-section-label" for="import-plan-textarea">
          Paste Share Link or Plan String
        </label>
        <textarea
          id="import-plan-textarea"
          class="import-plan-textarea"
          rows="3"
          placeholder="Paste a meal plan URL, query string, or chat message containing a plan link..."
          bind:value={rawInput}
        ></textarea>
        {#if parseError}
          <p class="import-error-message" role="alert">{parseError}</p>
        {/if}
      </div>
    {/if}

    {#if activeIncoming}
      <div class="import-window-meta">
        <span class="import-window-pill">{dateRangeLabel}</span>
        {#if hasLocalMeals}
          <span class="import-conflict-badge">
            Conflicts with {localMeals.length} local {localMeals.length === 1
              ? 'meal'
              : 'meals'}
          </span>
        {:else}
          <span class="import-empty-badge">Target week is empty</span>
        {/if}
      </div>

      {#if activeIncoming.unresolvedCount > 0}
        <div class="import-warning-banner" role="status">
          {activeIncoming.unresolvedCount}
          {activeIncoming.unresolvedCount === 1 ? 'recipe' : 'recipes'} could not
          be found in the catalog and will be skipped.
        </div>
      {/if}

      {#if hasLocalMeals}
        <div class="import-mobile-tabs">
          <ToggleGroup
            options={mobileTabOptions}
            selectedId={activeMobileTab}
            onChange={(id) => (activeMobileTab = id as 'incoming' | 'local')}
            fullWidth={true}
          />
        </div>
      {/if}

      <div
        class="import-comparison-grid"
        class:single-column={!hasLocalMeals}
      >
        <div
          class="import-plan-column"
          class:import-mobile-hidden={hasLocalMeals && activeMobileTab !== 'incoming'}
        >
          <div class="import-column-header">
            <span class="import-column-title">Incoming Plan</span>
            <span class="import-column-count">
              {activeIncoming.plan.length}
              {activeIncoming.plan.length === 1 ? 'meal' : 'meals'}
            </span>
          </div>
          <div class="import-day-list">
            {#each incomingGroups as group (group.key)}
              <div class="import-day-group">
                <div class="import-day-label">{group.label}</div>
                <ul class="import-meal-ul">
                  {#each group.items as meal, idx (group.key + idx)}
                    <li class="import-meal-li">
                      <span class="import-meal-title">{meal.title}</span>
                      <span class="import-meal-portions">
                        {meal.portions} srv
                      </span>
                    </li>
                  {/each}
                </ul>
              </div>
            {/each}
          </div>
        </div>

        {#if hasLocalMeals}
          <div
            class="import-plan-column"
            class:import-mobile-hidden={activeMobileTab !== 'local'}
          >
            <div class="import-column-header">
              <span class="import-column-title">My Local Draft</span>
              <span class="import-column-count">
                {localMeals.length}
                {localMeals.length === 1 ? 'meal' : 'meals'}
              </span>
            </div>
            <div class="import-day-list">
              {#each localGroups as group (group.key)}
                <div class="import-day-group">
                  <div class="import-day-label">{group.label}</div>
                  <ul class="import-meal-ul">
                    {#each group.items as meal, idx (group.key + idx)}
                      <li class="import-meal-li">
                        <span class="import-meal-title">{meal.title}</span>
                        <span class="import-meal-portions">
                          {meal.portions} srv
                        </span>
                      </li>
                    {/each}
                  </ul>
                </div>
              {/each}
            </div>
          </div>
        {/if}
      </div>
    {/if}
  </div>

  {#snippet footer()}
    <div class="import-footer-actions">
      {#if !activeIncoming}
        <button type="button" class="btn btn-secondary" onclick={onClose}>
          Cancel
        </button>
        <button type="button" class="btn btn-brand" disabled>
          Load Plan
        </button>
      {:else if hasLocalMeals}
        <button
          type="button"
          id="btn-import-keep"
          class="btn btn-secondary"
          onclick={onClose}
        >
          Keep My Draft
        </button>
        <button
          type="button"
          id="btn-import-merge"
          class="btn btn-secondary"
          onclick={() => handleCommit('merge')}
        >
          Merge Both
        </button>
        <button
          type="button"
          id="btn-import-load"
          class="btn btn-brand"
          onclick={() => handleCommit('replace')}
        >
          Load Shared Plan
        </button>
      {:else}
        <button type="button" class="btn btn-secondary" onclick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          id="btn-import-load"
          class="btn btn-brand"
          onclick={() => handleCommit('replace')}
        >
          Load Plan
        </button>
      {/if}
    </div>
  {/snippet}
</Modal>

<style>
  :global(.import-plan-modal-content) {
    max-width: 720px;
    width: 92vw;
  }

  .import-plan-wrapper {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1rem 1.25rem 1.25rem 1.25rem;
  }

  .import-input-section {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .import-section-label {
    color: var(--text-muted);
    font-size: 0.8rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .import-plan-textarea {
    background-color: var(--font-controls-bg);
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    box-sizing: border-box;
    color: var(--text-color);
    font-family: monospace;
    font-size: 0.82rem;
    line-height: 1.4;
    padding: 0.7rem 0.8rem;
    resize: vertical;
    width: 100%;
  }

  .import-plan-textarea:focus {
    border-color: var(--noonblue);
    outline: none;
  }

  .import-error-message {
    color: var(--danger-color);
    font-size: 0.82rem;
    font-weight: 600;
    margin: 0;
  }

  .import-window-meta {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    justify-content: space-between;
  }

  .import-window-pill {
    background: var(--noonblue-bg-light);
    border: 1px solid var(--noonblue-border-light);
    border-radius: 999px;
    color: var(--noonblue);
    font-size: 0.8rem;
    font-weight: 700;
    padding: 0.25rem 0.75rem;
  }

  .import-conflict-badge {
    color: var(--warning-color);
    font-size: 0.8rem;
    font-weight: 600;
  }

  .import-empty-badge {
    color: var(--text-muted);
    font-size: 0.8rem;
    font-weight: 600;
  }

  .import-warning-banner {
    background: var(--font-controls-bg);
    border: 1px solid var(--warning-color);
    border-radius: 8px;
    color: var(--text-color);
    font-size: 0.82rem;
    padding: 0.55rem 0.75rem;
  }

  .import-mobile-tabs {
    display: none;
  }

  .import-comparison-grid {
    display: grid;
    gap: 1rem;
    grid-template-columns: 1fr 1fr;
  }

  .import-comparison-grid.single-column {
    grid-template-columns: 1fr;
  }

  .import-plan-column {
    background: var(--font-controls-bg);
    border: 1px solid var(--border-ultra-subtle);
    border-radius: 10px;
    display: flex;
    flex-direction: column;
    max-height: 320px;
    overflow: hidden;
  }

  .import-column-header {
    align-items: center;
    border-bottom: 1px solid var(--border-ultra-subtle);
    display: flex;
    justify-content: space-between;
    padding: 0.55rem 0.75rem;
  }

  .import-column-title {
    color: var(--text-color);
    font-size: 0.82rem;
    font-weight: 700;
  }

  .import-column-count {
    color: var(--text-muted);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .import-day-list {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    overflow-y: auto;
    padding: 0.65rem 0.75rem;
  }

  .import-day-group {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .import-day-label {
    color: var(--text-muted);
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }

  .import-meal-ul {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .import-meal-li {
    align-items: center;
    display: flex;
    gap: 0.5rem;
    justify-content: space-between;
    font-size: 0.84rem;
  }

  .import-meal-title {
    color: var(--text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .import-meal-portions {
    color: var(--text-muted);
    flex-shrink: 0;
    font-size: 0.75rem;
    font-weight: 600;
  }

  .import-footer-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    justify-content: flex-end;
    width: 100%;
  }

  @media (max-width: 767px) {
    :global(.import-plan-modal-content) {
      width: 95vw;
    }

    .import-mobile-tabs {
      display: flex;
    }

    .import-comparison-grid {
      grid-template-columns: 1fr;
    }

    .import-mobile-hidden {
      display: none !important;
    }

    .import-footer-actions {
      justify-content: stretch;
    }

    .import-footer-actions :global(.btn) {
      flex: 1;
    }
  }
</style>
