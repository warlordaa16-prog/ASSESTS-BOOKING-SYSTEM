import { useCallback, useEffect, useState } from 'react';

export type ThemeMode = 'dark' | 'light';

export interface FontFeedOption {
  id: string;
  name: string;
  category: string;
  tagline: string;
  sansStack: string;
  displayStack: string;
  previewSample: string;
}

export const FONT_FEED: FontFeedOption[] = [
  {
    id: 'montserrat',
    name: 'Montserrat',
    category: 'Geometric Sans · OTF/TTF',
    tagline: 'Clean geometric sans-serif for headings and branding.',
    sansStack: "'Montserrat', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    displayStack: "'Montserrat', sans-serif",
    previewSample: 'Uganda Martyrs Lubaga Hospital — Asset Operations',
  },
  {
    id: 'open-sans',
    name: 'Open Sans',
    category: 'Readable UI · TTF',
    tagline: 'Neutral, readable UI and body text.',
    sansStack: "'Open Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    displayStack: "'Open Sans', sans-serif",
    previewSample: 'Ward B · Portable Ultrasound — Approved 08:30',
  },
  {
    id: 'roboto',
    name: 'Roboto',
    category: 'Neo-Grotesque · TTF',
    tagline: 'Versatile neo-grotesque for apps and web.',
    sansStack: "'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    displayStack: "'Roboto', sans-serif",
    previewSample: 'Patient Monitor #204 — Ready for Dispatch',
  },
  {
    id: 'lato',
    name: 'Lato',
    category: 'Warm Sans · TTF',
    tagline: 'Warm, balanced sans-serif for editorial and product copy.',
    sansStack: "'Lato', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    displayStack: "'Lato', sans-serif",
    previewSample: 'Maternity Ward Requisition · Schedule Verified',
  },
  {
    id: 'raleway',
    name: 'Raleway',
    category: 'Display & Body · TTF',
    tagline: 'Sleek display/body sans-serif with lots of weight range.',
    sansStack: "'Raleway', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    displayStack: "'Raleway', sans-serif",
    previewSample: '09:00 – 17:00 · Theatre Infusion Pump',
  },
  {
    id: 'bebas-neue',
    name: 'Bebas Neue',
    category: 'Condensed Display · OTF',
    tagline: 'Tall, condensed all-caps display font for posters.',
    sansStack: "'Bebas Neue', 'Open Sans', sans-serif",
    displayStack: "'Bebas Neue', sans-serif",
    previewSample: 'LUBAGA HOSPITAL · CRITICAL EQUIPMENT DISPATCH',
  },
  {
    id: 'great-vibes',
    name: 'Great Vibes',
    category: 'Calligraphy Script · OTF',
    tagline: 'Flowing calligraphy script for invites and accents.',
    sansStack: "'Great Vibes', 'Open Sans', cursive",
    displayStack: "'Great Vibes', cursive",
    previewSample: 'Uganda Martyrs Lubaga Hospital Operations',
  },
  {
    id: 'alex-brush',
    name: 'Alex Brush',
    category: 'Brush Script · OTF',
    tagline: 'Legible, classic brush script.',
    sansStack: "'Alex Brush', 'Open Sans', cursive",
    displayStack: "'Alex Brush', cursive",
    previewSample: 'Care, Stewardship & Clinical Excellence',
  },
];

const THEME_STORAGE_KEY = 'lubaga_theme_v1';
const FONT_STORAGE_KEY = 'lubaga_font_v1';
const APPEARANCE_EVENT = 'lubaga-appearance-change';
const DEFAULT_THEME: ThemeMode = 'dark';
const DEFAULT_FONT_ID = 'montserrat';

function hasDom(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

export function getFontById(fontId: string): FontFeedOption {
  return FONT_FEED.find((f) => f.id === fontId) ?? FONT_FEED[0];
}

export function getStoredTheme(): ThemeMode {
  if (!hasDom()) return DEFAULT_THEME;
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light' || saved === 'dark' ? saved : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function getStoredFontId(): string {
  if (!hasDom()) return DEFAULT_FONT_ID;
  try {
    const saved = window.localStorage.getItem(FONT_STORAGE_KEY);
    return saved && FONT_FEED.some((f) => f.id === saved) ? saved : DEFAULT_FONT_ID;
  } catch {
    return DEFAULT_FONT_ID;
  }
}

export function applyAppearancePreferences(theme: ThemeMode, fontId: string): void {
  if (!hasDom()) return;
  const root = document.documentElement;
  const font = getFontById(fontId);

  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  root.style.setProperty('--font-sans', font.sansStack);
  root.style.setProperty('--font-display', font.displayStack);

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', theme === 'light' ? '#eff4fc' : '#071026');
  }
}

export function setStoredTheme(theme: ThemeMode): void {
  if (!hasDom()) return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota errors
  }
  const fontId = getStoredFontId();
  applyAppearancePreferences(theme, fontId);
  window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT));
}

export function setStoredFontId(fontId: string): void {
  if (!hasDom()) return;
  const valid = getFontById(fontId).id;
  try {
    window.localStorage.setItem(FONT_STORAGE_KEY, valid);
  } catch {
    // Ignore storage quota errors
  }
  const theme = getStoredTheme();
  applyAppearancePreferences(theme, valid);
  window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT));
}

export function initAppearancePreferences(): void {
  applyAppearancePreferences(getStoredTheme(), getStoredFontId());
}

export function useAppearance() {
  const [theme, setThemeState] = useState<ThemeMode>(() => getStoredTheme());
  const [fontId, setFontIdState] = useState<string>(() => getStoredFontId());

  useEffect(() => {
    const sync = () => {
      setThemeState(getStoredTheme());
      setFontIdState(getStoredFontId());
    };
    window.addEventListener(APPEARANCE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(APPEARANCE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const setTheme = useCallback((nextTheme: ThemeMode) => {
    setStoredTheme(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setStoredTheme(getStoredTheme() === 'dark' ? 'light' : 'dark');
  }, []);

  const setFontId = useCallback((nextFontId: string) => {
    setStoredFontId(nextFontId);
  }, []);

  return {
    theme,
    fontId,
    activeFont: getFontById(fontId),
    fontFeed: FONT_FEED,
    setTheme,
    toggleTheme,
    setFontId,
  };
}
