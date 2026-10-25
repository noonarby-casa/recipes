<script lang="ts">
  import { onMount } from 'svelte';
  import { timersStore } from '../../stores/timers';
  import type { TimerState } from '../../types';
  import { formatTime, parseDuration } from '../../utils/timer';
  import Icon from '../primitives/Icon.svelte';

  interface Props {
    /** The raw duration string (e.g., '10m', '1-2h', '15-20 mins', '10 to 15 mins'). */
    duration: string;
    /** The zero-based index of this specific timer within the recipe. */
    index: number;
    /** The parent DOM element to which this timer belongs. */
    target: HTMLElement;
    /** Optional recipe title override (used when mounted outside a single recipe page). */
    recipeTitle?: string;
    /** Optional recipe URL override (used when mounted outside a single recipe page). */
    recipeUrl?: string;
  }

  let {
    duration,
    index,
    target,
    recipeTitle: recipeTitleProp,
    recipeUrl: recipeUrlProp,
  }: Props = $props();

  let domRecipeTitle: string = $state('');
  let domRecipeUrl: string = $state('');
  let recipeTitle: string = $derived(recipeTitleProp || domRecipeTitle);
  let recipeUrl: string = $derived(recipeUrlProp || domRecipeUrl);

  // Parse duration using shared utility
  let parsed = $derived(parseDuration(duration));

  let timerState: TimerState | undefined = $derived(
    $timersStore.list.find(
      (t) => t.recipeUrl === recipeUrl && t.timerIndex === index,
    ),
  );

  let elapsed: number = $derived.by(() => {
    if (!timerState) {
      return 0;
    }
    if (timerState.status === 'running' && timerState.startedAt !== null) {
      return (
        timerState.elapsedBeforeStart +
        Math.floor(($timersStore.now - timerState.startedAt) / 1000)
      );
    }
    return timerState.elapsedBeforeStart;
  });

  let remaining = $derived(parsed ? parsed.maxSeconds - elapsed : 0);

  let labelText = $derived.by(() => {
    if (!timerState) {
      return duration;
    }
    return formatTime(remaining);
  });

  let isBeyondRange = $derived(parsed && elapsed > parsed.maxSeconds);
  let isInRange = $derived(
    parsed && elapsed >= parsed.minSeconds && elapsed <= parsed.maxSeconds,
  );
  let hasStarted = $derived(!!timerState);
  let isRunning = $derived(timerState?.status === 'running');

  let mainButtonAriaLabel = $derived.by(() => {
    if (!hasStarted) {
      return `Start timer ${duration}`;
    }
    if (isRunning) {
      return `Pause timer, ${labelText} remaining`;
    }
    return `Resume timer, ${labelText} remaining`;
  });

  // Reactively sync classes on the target element
  $effect(() => {
    if (target) {
      if (hasStarted) {
        target.classList.add('has-started');
      } else {
        target.classList.remove('has-started');
      }

      if (isRunning) {
        target.classList.add('is-running');
      } else {
        target.classList.remove('is-running');
      }

      if (isInRange) {
        target.classList.add('is-in-range');
      } else {
        target.classList.remove('is-in-range');
      }

      if (isBeyondRange) {
        target.classList.add('is-beyond-range');
      } else {
        target.classList.remove('is-beyond-range');
      }
    }
  });

  function handlePlayPause(e: Event) {
    e.preventDefault();
    if (!parsed) {
      return;
    }
    timersStore.startTimer(
      recipeTitle,
      recipeUrl,
      index,
      duration,
      parsed.minSeconds,
      parsed.maxSeconds,
    );
  }

  function handleReset(e: Event) {
    e.preventDefault();
    e.stopPropagation();
    timersStore.resetTimer(recipeUrl, index);
  }

  onMount(() => {
    if (!recipeTitleProp) {
      const titleEl = document.querySelector('.recipe-title-bar h1');
      domRecipeTitle = (titleEl ? titleEl.textContent?.trim() : '') || 'Recipe';
    }
    if (!recipeUrlProp) {
      domRecipeUrl = window.location.pathname;
    }

    if (target && parsed) {
      const inactiveWidth = target.getBoundingClientRect().width;

      // Construct an offscreen active state clone to measure true active width including reset button
      const mockTimer = document.createElement('span');
      mockTimer.className = 'recipe-timer btn btn-brand has-started';
      mockTimer.style.position = 'absolute';
      mockTimer.style.visibility = 'hidden';
      mockTimer.style.pointerEvents = 'none';
      mockTimer.style.whiteSpace = 'nowrap';

      const mockBtn = document.createElement('button');
      mockBtn.className = 'recipe-timer-btn';
      mockBtn.type = 'button';

      const mockIconSpan = document.createElement('span');
      mockIconSpan.className = 'timer-icon';
      const mockSvg = document.createElement('span');
      mockSvg.style.display = 'inline-block';
      mockSvg.style.width = '14px';
      mockSvg.style.height = '14px';
      mockIconSpan.appendChild(mockSvg);

      const mockLabel = document.createElement('span');
      mockLabel.className = 'timer-label';
      mockLabel.textContent = formatTime(parsed.maxSeconds);

      mockBtn.appendChild(mockIconSpan);
      mockBtn.appendChild(mockLabel);

      const mockReset = document.createElement('button');
      mockReset.className = 'recipe-timer-reset';
      mockReset.type = 'button';
      mockReset.style.display = 'inline-flex';
      const mockResetSvg = document.createElement('span');
      mockResetSvg.style.display = 'inline-block';
      mockResetSvg.style.width = '14px';
      mockResetSvg.style.height = '14px';
      mockReset.appendChild(mockResetSvg);

      mockTimer.appendChild(mockBtn);
      mockTimer.appendChild(mockReset);

      document.body.appendChild(mockTimer);
      const activeWidth = mockTimer.getBoundingClientRect().width;
      document.body.removeChild(mockTimer);

      if (inactiveWidth > 0 && activeWidth > 0) {
        const lockedWidth = Math.ceil(Math.max(inactiveWidth, activeWidth));
        target.style.minWidth = `${lockedWidth}px`;
      }
    }
  });
</script>

<button
  class="recipe-timer-btn"
  type="button"
  onclick={handlePlayPause}
  aria-label={mainButtonAriaLabel}
>
  <span class="timer-icon">
    {#if isRunning}
      <Icon
        name="pause"
        size={14}
        strokeWidth={2.5}
        class="timer-svg-icon timer-pause-icon"
      />
    {:else}
      <Icon
        name="play"
        size={14}
        strokeWidth={2.5}
        class="timer-svg-icon timer-play-icon"
      />
    {/if}
  </span>
  <span class="timer-label">{labelText}</span>
</button>

<button
  class="recipe-timer-reset"
  type="button"
  onclick={handleReset}
  aria-label="Reset timer"
  title="Reset timer"
>
  <Icon
    name="reset"
    size={14}
    strokeWidth={2.5}
    class="timer-svg-icon timer-reset-icon"
  />
</button>

<style>
  :global(.recipe-timer) {
    align-items: center;
    border: 1px solid transparent;
    border-radius: 20px;
    box-sizing: border-box;
    display: inline-flex;
    font-size: 0.9em;
    line-height: 1.2;
    margin: 0 0.3rem;
    padding: 0 !important;
    overflow: hidden;
    transition:
      background-color 0.2s cubic-bezier(0.4, 0, 0.2, 1),
      box-shadow 0.2s cubic-bezier(0.4, 0, 0.2, 1),
      transform 0.2s cubic-bezier(0.4, 0, 0.2, 1),
      min-width 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    user-select: none;
    vertical-align: -0.15em;
    white-space: nowrap;
  }

  :global(.recipe-timer:hover) {
    box-shadow: 0 6px 14px var(--noonblue-shadow);
    transform: translateY(-0.5px);
  }

  :global(.recipe-timer:active) {
    transform: translateY(0.5px) scale(0.97);
  }

  .recipe-timer-btn {
    align-items: center;
    background: transparent;
    border: none;
    color: #fff;
    cursor: pointer;
    display: inline-flex;
    font-family: inherit;
    font-size: inherit;
    font-weight: 600;
    gap: 0.35rem;
    line-height: 1.2;
    padding: 0.15rem 0.6rem;
    transition: background-color 0.2s ease;
    flex-grow: 1;
    flex-shrink: 0;
    justify-content: center;
    white-space: nowrap;
  }

  .recipe-timer-btn:focus-visible {
    outline: 2px solid var(--accent, #fff);
    outline-offset: -2px;
  }

  .recipe-timer-btn:hover {
    background-color: rgba(0, 0, 0, 0.08);
  }

  .recipe-timer-reset {
    align-items: center;
    background: transparent;
    border: none;
    border-left: 1.5px solid rgba(255, 255, 255, 0.25);
    color: rgba(255, 255, 255, 0.9);
    cursor: pointer;
    display: none; /* Hidden by default */
    font-size: inherit;
    justify-content: center;
    line-height: 1.2;
    padding: 0.15rem 0.4rem;
    transition:
      background-color 0.2s ease,
      color 0.2s ease;
    width: 28px; /* Generous touch target for tablets */
    flex-shrink: 0;
    box-sizing: border-box;
    white-space: nowrap;
  }

  .recipe-timer-reset:focus-visible {
    outline: 2px solid var(--accent, #fff);
    outline-offset: -2px;
  }

  .recipe-timer-reset:hover {
    background-color: rgba(255, 255, 255, 0.18);
    color: #fff;
  }

  /* Show reset button when active or paused */
  :global(.recipe-timer.has-started) .recipe-timer-reset {
    display: inline-flex;
  }

  /* Running State */
  :global(.recipe-timer.is-running) {
    animation: timer-pulse 2s infinite ease-in-out;
  }

  @keyframes timer-pulse {
    0%,
    100% {
      box-shadow: 0 0 0 0 rgba(0, 128, 216, 0.4);
    }

    50% {
      box-shadow: 0 0 0 5px rgba(0, 128, 216, 0.15);
    }
  }

  /* Hide brand background gradient pseudo-element once timer starts */
  :global(.recipe-timer.has-started::before) {
    display: none !important;
  }

  /* Base started style (blue/running) */
  :global(.recipe-timer.has-started) {
    background: var(--btn-brand-bg) !important;
    border: 1px solid transparent !important;
    box-shadow: 0 3px 8px var(--noonblue-shadow-subtle) !important;
  }

  /* Green State: In Range / Complete */
  :global(.recipe-timer.is-in-range) {
    background-color: var(--timer-in-range-bg-start) !important;
    background-image: linear-gradient(
      135deg,
      var(--timer-in-range-bg-start),
      var(--timer-in-range-bg-end)
    ) !important;
    box-shadow: 0 4px 10px var(--timer-in-range-shadow) !important;
  }

  :global(.recipe-timer.is-in-range.is-running) {
    animation: timer-pulse-green 2s infinite ease-in-out;
  }

  @keyframes timer-pulse-green {
    0%,
    100% {
      box-shadow: 0 0 0 0 var(--timer-in-range-pulse-0);
    }

    50% {
      box-shadow: 0 0 0 5px var(--timer-in-range-pulse-50);
    }
  }

  /* Orange State: Beyond Range (Overtime) */
  :global(.recipe-timer.is-beyond-range) {
    background-color: var(--timer-beyond-range-bg-start) !important;
    background-image: linear-gradient(
      135deg,
      var(--timer-beyond-range-bg-start),
      var(--timer-beyond-range-bg-end)
    ) !important;
    box-shadow: 0 4px 10px var(--timer-beyond-range-shadow) !important;
  }

  :global(.recipe-timer.is-beyond-range.is-running) {
    animation: timer-pulse-orange 1s infinite ease-in-out;
  }

  @keyframes timer-pulse-orange {
    0%,
    100% {
      box-shadow: 0 0 0 0 var(--timer-beyond-range-pulse-0);
    }

    50% {
      box-shadow: 0 0 0 5px var(--timer-beyond-range-pulse-50);
    }
  }

  /* Unified Paused State - wins over other active states via class specificity */
  :global(.recipe-timer.has-started:not(.is-running)) {
    background: var(--timer-paused-bg) !important;
    border: 1px solid var(--timer-paused-border) !important;
    box-shadow: none !important;
  }

  :global(.recipe-timer.has-started:not(.is-running)) .recipe-timer-btn {
    color: var(--timer-paused-text) !important;
  }

  :global(.recipe-timer.has-started:not(.is-running)) .recipe-timer-reset {
    border-left-color: var(--timer-paused-border) !important;
    color: var(--timer-paused-text) !important;
  }

  :global(.recipe-timer.has-started:not(.is-running)) .recipe-timer-btn:hover,
  :global(.recipe-timer.has-started:not(.is-running)) .recipe-timer-reset:hover {
    background-color: var(--border-subtle);
  }

  /* SVG Icon support */
  .timer-icon {
    align-items: center;
    display: inline-flex;
    justify-content: center;
  }

  :global(.timer-svg-icon) {
    display: block;
    flex-shrink: 0;
  }

  /* Toggle play/pause SVG icons based on running state */
  :global(.recipe-timer) :global(.timer-pause-icon) {
    display: none;
  }

  :global(.recipe-timer.is-running) :global(.timer-play-icon) {
    display: none;
  }

  :global(.recipe-timer.is-running) :global(.timer-pause-icon) {
    display: block;
  }

  /* Prevent reflow on countdown update / negative sign */
  .timer-label {
    display: inline-block;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  :global(.recipe-timer.has-started) .timer-label {
    min-width: 6ch;
  }
</style>
