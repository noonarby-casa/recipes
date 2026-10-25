<script lang="ts">
  import { get } from 'svelte/store';
  import { recipesStore } from '../../stores/recipes';
  import { buildCookUrl } from '../../utils/urlSync';
  import RecipeSelectorModal from './RecipeSelectorModal.svelte';

  interface Props {
    /** The permalink of the current host recipe, if mounted on a single recipe page. */
    currentPermalink?: string;
    /** Text label for the pairing button. */
    buttonText?: string;
    /** Visual style variant. */
    variant?: 'header' | 'chip' | 'icon';
    /** Optional callback when a companion recipe is selected. If omitted, routes directly to /cook/. */
    onSelect?: (permalink: string) => void;
    /** Optional map of recipe permalink -> dish highlight color for the selector modal. */
    highlightedRecipes?: Record<string, { bg: string; border: string; text: string }>;
  }

  let {
    currentPermalink = '',
    buttonText = 'Cook with...',
    variant = 'header',
    onSelect,
    highlightedRecipes,
  }: Props = $props();

  let isModalOpen = $state(false);

  async function openModal() {
    if (get(recipesStore).length === 0) {
      try {
        const res = await fetch('/index.json');
        if (res.ok) {
          const data = await res.json();
          recipesStore.set(data);
        }
      } catch (err) {
        console.error('Failed to load recipes index:', err);
      }
    }
    isModalOpen = true;
  }

  function handleRecipeSelected(selectedPermalink: string) {
    isModalOpen = false;
    if (onSelect) {
      onSelect(selectedPermalink);
      return;
    }

    const norm = (p: string) => p.replace(/\/+$/, '').replace(/^\/+/, '');
    const current = currentPermalink || window.location.pathname;
    const permalinks =
      norm(current) && norm(current) !== norm(selectedPermalink)
        ? [current, selectedPermalink]
        : [selectedPermalink];
    window.location.href = buildCookUrl(permalinks, get(recipesStore));
  }
</script>

<button
  type="button"
  class="cook-pairing-btn variant-{variant}"
  onclick={openModal}
  title="Cook multiple dishes together"
  aria-label={buttonText}
>
  <span class="cook-btn-icon" aria-hidden="true">🍳</span>
  {#if variant !== 'icon'}
    <span class="cook-btn-label">{buttonText}</span>
  {/if}
</button>

<RecipeSelectorModal
  isOpen={isModalOpen}
  day="supplemental"
  onClose={() => (isModalOpen = false)}
  onSelect={handleRecipeSelected}
  {highlightedRecipes}
/>

<style>
  .cook-pairing-btn {
    align-items: center;
    background: var(--btn-bg, #ffffff);
    border: 1px solid var(--border-color, rgba(0, 0, 0, 0.12));
    border-radius: 8px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
    color: var(--text-color, #1e293b);
    cursor: pointer;
    display: inline-flex;
    font-size: 0.85rem;
    font-weight: 600;
    gap: 0.45rem;
    height: 34px;
    justify-content: center;
    line-height: 1;
    padding: 0 0.75rem;
    transition: all 0.2s ease;
    white-space: nowrap;
  }

  .cook-pairing-btn:hover {
    background: var(--noonblue-btn-hover-bg, rgba(0, 81, 140, 0.05));
    border-color: var(--noonblue, #005ec4);
    color: var(--noonblue, #005ec4);
  }

  .cook-pairing-btn.variant-chip {
    border-radius: 8px;
    border-style: dashed;
    font-size: 0.8rem;
    height: 44px;
    padding: 0 0.75rem;
  }

  .cook-pairing-btn.variant-icon {
    background: transparent;
    border: 1px solid var(--btn-border);
    border-radius: 50%;
    box-shadow: var(--btn-shadow);
    height: 36px;
    justify-content: center;
    padding: 0;
    width: 36px;
  }

  .cook-pairing-btn.variant-icon:hover {
    transform: scale(1.05);
  }

  .cook-pairing-btn.variant-icon:active {
    transform: scale(0.95);
  }

  .cook-btn-icon {
    display: inline-flex;
    font-size: 0.95rem;
    line-height: 1;
  }

  @media (max-width: 640px) {
    .cook-pairing-btn.variant-header .cook-btn-label {
      display: none;
    }
    .cook-pairing-btn.variant-header {
      padding: 0 0.5rem;
      width: 34px;
    }
  }
</style>
