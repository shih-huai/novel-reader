// 閱讀設定：所有書共用一套，存在 localStorage。

export type Theme = 'day' | 'night' | 'sepia';
export type PageMode = 'scroll' | 'page';

export interface Settings {
  fontSize: number;
  lineHeight: number;
  theme: Theme;
  toTraditional: boolean;
  mode: PageMode;
}

export const DEFAULT_SETTINGS: Settings = {
  fontSize: 19,
  lineHeight: 1.8,
  theme: 'sepia',
  toTraditional: false,
  mode: 'scroll',
};

export const FONT_SIZE = { min: 14, max: 30, step: 1 };
export const LINE_HEIGHT = { min: 1.4, max: 2.6, step: 0.2 };

const KEY = 'novel-reader:settings';

export function sanitizeSettings(raw: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS };
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>;
    if (typeof r.fontSize === 'number') s.fontSize = clamp(r.fontSize, FONT_SIZE.min, FONT_SIZE.max);
    if (typeof r.lineHeight === 'number') s.lineHeight = clamp(r.lineHeight, LINE_HEIGHT.min, LINE_HEIGHT.max);
    if (r.theme === 'day' || r.theme === 'night' || r.theme === 'sepia') s.theme = r.theme;
    if (typeof r.toTraditional === 'boolean') s.toTraditional = r.toTraditional;
    if (r.mode === 'scroll' || r.mode === 'page') s.mode = r.mode;
  }
  return s;
}

function clamp(n: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, n)) * 10) / 10;
}

export function loadSettings(): Settings {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
  applyTheme(s);
}

export function applyTheme(s: Settings): void {
  document.documentElement.dataset.theme = s.theme;
  const color = { day: '#ffffff', night: '#141414', sepia: '#f4ecd8' }[s.theme];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}
