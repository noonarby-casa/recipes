<script lang="ts">
  import type { PlannedItem } from '../../types';
  import { plannerStore } from '../../stores/planner';
  import RecipeCard from './RecipeCard.svelte';
  import { recipesStore } from '../../stores/recipes';
  import { buildCookUrl } from '../../utils/urlSync';
  import Icon from '../primitives/Icon.svelte';
  import {
    isControlTarget,
    movePlannedItem,
    handlePointerDragStart,
  } from '../../utils/plannerDrag';

  interface Props {
    /** The abbreviation of the day of the week (e.g. 'mon', 'tue'). */
    day: string;
    /** The full display name of the day (e.g. 'Monday'). */
    dayName: string;
    /** Whether the meal planner is currently in edit mode. */
    editMode: boolean;
    /** Callback triggered when adding a new recipe to this specific day. */
    onAddRecipe: () => void;
    /** Callback triggered when swapping an existing recipe on this day. */
    onSwapRecipe: (item: PlannedItem) => void;
    /** Callback triggered when editing the portions or scale details of a recipe on this day. */
    onEditDetails: (item: PlannedItem) => void;
  }

  let { day, dayName, editMode, onAddRecipe, onSwapRecipe, onEditDetails }: Props = $props();

  let items = $derived($plannerStore.plan.filter((p) => (p.date || p.day) === day));

  let cookableItems = $derived(items.filter((p) => Boolean(p.permalink)));

  let cookUrl = $derived.by(() =>
    buildCookUrl(
      cookableItems.map((p) => p.permalink ?? ''),
      $recipesStore,
    ),
  );

  let isDragOver = $state(false);

  function handleDragStart(e: DragEvent, item: PlannedItem) {
    const target = e.target as HTMLElement;
    if (isControlTarget(target)) {
      e.preventDefault();
      return;
    }
    if (e.dataTransfer) {
      e.dataTransfer.setData('text/plain', item.instanceId);
      e.dataTransfer.effectAllowed = 'move';
    }
    const trashZone = document.getElementById('planner-trash-zone');
    if (trashZone) {
      trashZone.style.display = 'flex';
    }
  }

  function handleDragEnd() {
    const trashZone = document.getElementById('planner-trash-zone');
    if (trashZone) {
      trashZone.style.display = 'none';
    }
  }

  function handleDragOver(e: DragEvent) {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
    isDragOver = true;
  }

  function handleDragLeave() {
    isDragOver = false;
  }

  function handleDrop(e: DragEvent, targetItem?: PlannedItem) {
    e.preventDefault();
    isDragOver = false;

    const trashZone = document.getElementById('planner-trash-zone');
    if (trashZone) {
      trashZone.style.display = 'none';
    }

    const draggedId = e.dataTransfer?.getData('text/plain');
    if (!draggedId) {return;}

    const nextPlan = movePlannedItem(
      $plannerStore.plan,
      draggedId,
      day,
      targetItem?.instanceId
    );
    plannerStore.reorderRecipes(nextPlan);
  }

  let dayTotalMin = $derived.by(() => {
    let prep = 0;
    let cook = 0;
    items.forEach((dm) => {
      const r = $recipesStore.find((rec) => rec.permalink === dm.permalink);
      if (!r) {return;}
      r.times.forEach((t) => {
        const min = parseInt(t.time) || 0;
        if (t.step.toLowerCase() === 'prep') {prep += min;}
        if (t.step.toLowerCase() === 'cook') {cook += min;}
      });
    });
    return prep + cook;
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="day-column"
  class:drag-over={isDragOver}
  data-day={day}
  ondragover={handleDragOver}
  ondragleave={handleDragLeave}
  ondrop={(e) => handleDrop(e)}
>
  <div class="day-header">
    <span class="day-title">{dayName}</span>
    <div class="day-header-right">
      {#if dayTotalMin > 0}
        <span class="day-time-badge">{dayTotalMin} min</span>
      {/if}
      {#if !editMode && day !== 'supplemental' && cookableItems.length >= 2}
        <a
          href={cookUrl}
          class="day-header-cook-btn"
          aria-label="Cook meals for {dayName}"
          title="Cook meals for {dayName}"
        >
          🍳
        </a>
      {/if}
      {#if editMode}
        <button
          type="button"
          class="day-header-add-btn"
          aria-label="Add recipe to {dayName}"
          title="Add recipe to {dayName}"
          onclick={onAddRecipe}
        >
          <Icon name="plus" size={13} strokeWidth={2.5} />
        </button>
      {/if}
    </div>
  </div>

  <div class="day-recipes-list" data-day={day}>
    {#each items as item (item.instanceId)}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="drag-wrapper"
        data-instance-id={item.instanceId}
        draggable={editMode ? "true" : "false"}
        ondragstart={(e) => handleDragStart(e, item)}
        ondragend={handleDragEnd}
        ondragover={handleDragOver}
        ondragleave={handleDragLeave}
        ondrop={(e) => { e.stopPropagation(); handleDrop(e, item); }}
        onpointerdown={(e) => {
          handlePointerDragStart(e, {
            item,
            editMode,
            onMove: (draggedId, targetDayKey, targetCardId) => {
              const nextPlan = movePlannedItem(
                $plannerStore.plan,
                draggedId,
                targetDayKey,
                targetCardId
              );
              plannerStore.reorderRecipes(nextPlan);
            },
            onRemove: (draggedId) => {
              plannerStore.removeRecipe(draggedId);
            },
          });
        }}
        ontouchstart={(e) => {
          handlePointerDragStart(e, {
            item,
            editMode,
            onMove: (draggedId, targetDayKey, targetCardId) => {
              const nextPlan = movePlannedItem(
                $plannerStore.plan,
                draggedId,
                targetDayKey,
                targetCardId
              );
              plannerStore.reorderRecipes(nextPlan);
            },
            onRemove: (draggedId) => {
              plannerStore.removeRecipe(draggedId);
            },
          });
        }}
      >
        <RecipeCard
          {item}
          variant="planner"
          {editMode}
          onRemove={() => plannerStore.removeRecipe(item.instanceId)}
          onSwap={() => onSwapRecipe(item)}
          onEditDetails={() => onEditDetails(item)}
        />
      </div>
    {/each}
  </div>

  {#if editMode && items.length === 0}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="empty-slot-box" data-day={day} title="Add recipe to {dayName}" onclick={onAddRecipe}>
      <span class="empty-slot-plus">+</span>
    </div>
  {/if}
</div>

<style>
  .day-column {
    background-color: var(--recipe-title-bg);
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-height: 150px;
    padding: 0.75rem;
    transition: all 0.2s ease;
  }

  .day-column:hover {
    border-color: var(--border-color);
  }

  .day-column.drag-over {
    background-color: var(--noonblue-bg-light);
    border-color: var(--noonblue);
    box-shadow: inset 0 0 0 1px var(--noonblue);
  }

  .day-header {
    align-items: center;
    border-bottom: 1px solid var(--border-ultra-subtle);
    display: flex;
    justify-content: space-between;
    padding-bottom: 0.4rem;
  }

  .day-header-right {
    align-items: center;
    display: flex;
    gap: 0.4rem;
  }

  .day-header-add-btn {
    align-items: center;
    background: var(--font-controls-bg);
    border: 1px solid var(--border-ultra-subtle);
    border-radius: 6px;
    color: var(--noonblue);
    cursor: pointer;
    display: inline-flex;
    height: 22px;
    justify-content: center;
    padding: 0;
    transition: all 0.2s ease;
    width: 22px;
  }

  .day-header-cook-btn {
    align-items: center;
    background: var(--font-controls-bg);
    border: 1px solid var(--border-ultra-subtle);
    border-radius: 6px;
    cursor: pointer;
    display: inline-flex;
    font-size: 0.75rem;
    height: 22px;
    justify-content: center;
    line-height: 1;
    text-decoration: none;
    transition: all 0.2s ease;
    width: 22px;
  }

  .day-header-cook-btn:hover {
    background-color: var(--noonblue-btn-hover-bg);
    border-color: var(--noonblue);
    transform: scale(1.08);
  }

  .day-header-add-btn:hover {
    background-color: var(--noonblue);
    border-color: var(--noonblue);
    color: #ffffff;
  }

  .day-title {
    color: var(--text-title);
    font-size: 0.9rem;
    font-weight: 700;
    text-transform: capitalize;
  }

  .day-time-badge {
    color: var(--text-muted);
    font-size: 0.7rem;
    font-weight: 600;
  }

  .day-recipes-list {
    display: flex;
    flex-direction: column;
    flex: 1;
    gap: 0.6rem;
    min-height: 80px;
  }

  @media (min-width: 768px) {
    .day-column[data-day="supplemental"] .day-recipes-list {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 0.75rem;
    }

    .day-column[data-day="supplemental"] :global(.empty-slot-box) {
      max-width: 180px;
    }
  }

  @media (max-width: 767px) {
    .day-column {
      min-height: auto;
      padding: 0.75rem 1rem;
    }

    .day-recipes-list :global(.recipe-card-unified) {
      display: flex;
      flex-direction: column;
      width: 100%;
    }

    .day-recipes-list :global(.recipe-card-title) {
      font-size: 0.85rem;
      line-height: 1.3;
    }
  }
</style>

