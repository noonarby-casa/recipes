const FALLBACK_RECIPE_SOURCE = 'Homemade';
const FALLBACK_STORE_LAYOUT_ID = 'standard';

export function getDefaultRecipeSource(): string {
  if (typeof document !== 'undefined') {
    const val = document.documentElement.dataset['defaultRecipeSource'];
    if (val) {
      return val;
    }
  }
  return FALLBACK_RECIPE_SOURCE;
}

export function getDefaultStoreLayoutId(): string {
  if (typeof document !== 'undefined') {
    const val = document.documentElement.dataset['defaultStoreLayout'];
    if (val) {
      return val;
    }
  }
  return FALLBACK_STORE_LAYOUT_ID;
}
