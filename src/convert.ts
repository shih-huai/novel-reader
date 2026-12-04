// 簡繁轉換：只在打開設定時才載入字典（約 1MB）。只轉字，不改用詞。
type Fn = (s: string) => string;
let converter: Promise<Fn> | null = null;

export function loadConverter(): Promise<Fn> {
  converter ??= import('opencc-js/cn2t').then((m) => m.Converter({ from: 'cn', to: 'tw' }));
  return converter;
}
