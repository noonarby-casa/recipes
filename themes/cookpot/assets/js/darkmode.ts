export type ThemeOption = 'light' | 'dark' | 'system';

export function getThemePreference(): ThemeOption {
  if (typeof localStorage === 'undefined') {
    return 'system';
  }
  const saved = localStorage.getItem('theme');
  if (saved === 'light' || saved === 'dark' || saved === 'system') {
    return saved;
  }
  return 'system';
}

const LIGHT_THEME_COLOR = '#ffffff';
const DARK_THEME_COLOR = '#121212';

function updateThemeColorMeta(isDark: boolean): void {
  if (typeof document === 'undefined') {
    return;
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR);
  }
}

function applyTheme(theme: ThemeOption): void {
  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark-mode', isDark);
  updateThemeColorMeta(isDark);
}

export function setThemePreference(theme: ThemeOption): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('theme', theme);
  }
  applyTheme(theme);
}

export function initDarkMode(): void {
  if (typeof window === 'undefined') {
    return;
  }
  updateThemeColorMeta(
    document.documentElement.classList.contains('dark-mode'),
  );
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const handleMediaChange = (e: MediaQueryListEvent) => {
    if (getThemePreference() === 'system') {
      document.documentElement.classList.toggle('dark-mode', e.matches);
      updateThemeColorMeta(e.matches);
    }
  };
  if (mediaQuery.addEventListener) {
    mediaQuery.addEventListener('change', handleMediaChange);
  }
}
