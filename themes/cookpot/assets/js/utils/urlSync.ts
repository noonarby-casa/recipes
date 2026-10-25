/**
 * Central Atomic URL Parameter Manager & Popstate Event Bus
 */

type UrlChangeCallback = (params: URLSearchParams) => void;

let listeners: UrlChangeCallback[] = [];
let pendingUpdates: Record<string, string | null> = {};
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let popstateInitialized = false;

function initPopstateListener() {
  if (popstateInitialized || typeof window === 'undefined') {
    return;
  }
  popstateInitialized = true;
  window.addEventListener('popstate', () => {
    const params = new URLSearchParams(window.location.search);
    listeners.forEach((cb) => cb(params));
  });
}

/**
 * Reads current URLSearchParams.
 */
export function getUrlParams(): URLSearchParams {
  if (typeof window === 'undefined') {
    return new URLSearchParams();
  }
  return new URLSearchParams(window.location.search);
}

/**
 * Registers a callback to be notified when the URL query parameters change (e.g. popstate).
 */
export function onUrlChange(cb: UrlChangeCallback): () => void {
  initPopstateListener();
  listeners.push(cb);
  return () => {
    listeners = listeners.filter((l) => l !== cb);
  };
}

/**
 * Atomically updates URL query parameters without clobbering existing parameters owned by other stores.
 */
export function updateUrlParams(
  updates: Record<string, string | null>,
  mode: 'replace' | 'push' = 'replace',
  debounceMs = 150,
): void {
  if (typeof window === 'undefined') {
    return;
  }

  // Merge into pending updates
  Object.assign(pendingUpdates, updates);

  const applyUpdates = () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }

    const currentParams = new URLSearchParams(window.location.search);
    let changed = false;

    Object.entries(pendingUpdates).forEach(([key, val]) => {
      const currentVal = currentParams.get(key);
      if (val === null || val === undefined || val === '') {
        if (currentParams.has(key)) {
          currentParams.delete(key);
          changed = true;
        }
      } else if (currentVal !== val) {
        currentParams.set(key, val);
        changed = true;
      }
    });

    pendingUpdates = {};

    if (changed) {
      const searchStr = currentParams.toString();
      const newUrl =
        window.location.pathname +
        (searchStr ? `?${searchStr}` : '') +
        window.location.hash;

      if (mode === 'push') {
        window.history.pushState(null, '', newUrl);
      } else {
        window.history.replaceState(null, '', newUrl);
      }

      // Notify listeners
      listeners.forEach((cb) => cb(currentParams));
    }
  };

  if (debounceMs > 0) {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(applyUpdates, debounceMs);
  } else {
    applyUpdates();
  }
}

/**
 * Parses a token like "rec12" or "apple-pie4" or "c6" into the recipe code and numeric portion count.
 */
export function parseRecipePortionToken(token: string): {
  code: string;
  portions: number | null;
} {
  let digitIndex = -1;
  for (let i = 0; i < token.length; i++) {
    const char = token.charAt(i);
    if (char >= '0' && char <= '9') {
      digitIndex = i;
      break;
    }
  }

  if (digitIndex !== -1) {
    const code = token.slice(0, digitIndex);
    const portions = parseInt(token.slice(digitIndex), 10);
    return {
      code,
      portions: isNaN(portions) ? null : portions,
    };
  }

  return {
    code: token,
    portions: null,
  };
}

/**
 * Converts a recipe permalink to its compact shortId code (or fallback permalink).
 */
export function permalinkToCode(
  permalink: string,
  recipes: Array<{ permalink: string; shortId?: string }>,
): string {
  const rec = recipes.find((r) => r.permalink === permalink);
  return rec && rec.shortId ? rec.shortId : permalink;
}

/**
 * Resolves a compact recipe shortId code back to its full permalink path.
 */
export function codeToPermalink(
  code: string,
  recipes: Array<{ permalink: string; shortId?: string }>,
): string {
  const rec = recipes.find((r) => r.shortId === code);
  if (rec) {
    return rec.permalink;
  }
  return `/${code}/`;
}

const TIME_PARAM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Returns true if the value is a valid 24-hour `HH:MM` time string. */
export function isValidTimeParam(val: string): boolean {
  return TIME_PARAM_REGEX.test(val);
}

/**
 * Resolves a 24-hour `HH:MM` string to a local epoch timestamp in milliseconds.
 * Rolls forward to tomorrow (+24h) only if the time is more than 1 hour before `nowMs`.
 */
export function parseTimeParamToMs(hhmm: string, nowMs: number): number | null {
  if (!isValidTimeParam(hhmm)) {
    return null;
  }
  const [hoursStr, minutesStr] = hhmm.split(':');
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);
  const target = new Date(nowMs);
  target.setHours(hours, minutes, 0, 0);
  if (target.getTime() < nowMs - 60 * 60 * 1000) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}

/** Formats a local epoch timestamp into a 24-hour `HH:MM` string for `<input type="time">`. */
export function formatMsToTimeInput(ms: number): string {
  const date = new Date(ms);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Builds a `/cook/?recipes=...` URL using compact recipe shortIds (falling back
 * to normalized permalink slugs when a recipe has no shortId).
 * Optionally appends `&at=HH:MM` when a valid target ready-at time is pinned.
 */
export function buildCookUrl(
  permalinks: string[],
  recipes: Array<{ permalink: string; shortId?: string }>,
  readyAt?: string | null,
): string {
  const norm = (p: string) => p.replace(/^\/+|\/+$/g, '');
  const codes = permalinks
    .map((p) => {
      const target = norm(p);
      if (!target) {
        return '';
      }
      const matched = recipes.find((r) => norm(r.permalink) === target);
      return matched?.shortId || target;
    })
    .filter(Boolean);
  const base = `/cook/?recipes=${codes.map((c) => encodeURIComponent(c)).join(',')}`;
  if (readyAt && isValidTimeParam(readyAt)) {
    return `${base}&at=${readyAt}`;
  }
  return base;
}
