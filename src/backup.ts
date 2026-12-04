// 備份：所有閱讀進度＋閱讀設定，不含書的內容。匯入時依書名對回各本書。
import { allProgress, listBooks, setProgress, type Progress } from './db';
import { loadSettings, sanitizeSettings, saveSettings, type Settings } from './settings';

interface BackupFile {
  app: 'novel-reader';
  version: 1;
  exportedAt: string;
  settings: Settings;
  progress: Progress[];
}

export async function exportBackup(): Promise<void> {
  const data: BackupFile = {
    app: 'novel-reader',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    progress: await allProgress(),
  };
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const name = `閱讀器備份-${stamp}.json`;
  const file = new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' });

  // iPhone：用分享選單 →「儲存到檔案」放進 iCloud Drive
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export interface RestoreResult {
  restored: number;
  unmatched: string[];
}

export async function importBackup(file: File): Promise<RestoreResult> {
  let data: Partial<BackupFile>;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('這不是備份檔');
  }
  if (data.app !== 'novel-reader' || !Array.isArray(data.progress)) throw new Error('這不是閱讀器的備份檔');

  saveSettings(sanitizeSettings(data.settings));
  const titles = new Set((await listBooks()).map((b) => b.title));
  const result: RestoreResult = { restored: 0, unmatched: [] };
  for (const p of data.progress) {
    if (typeof p?.title !== 'string') continue;
    if (!titles.has(p.title)) {
      result.unmatched.push(p.title);
      continue;
    }
    await setProgress({ title: p.title, chapter: Math.max(0, p.chapter | 0), paragraph: Math.max(0, p.paragraph | 0) });
    result.restored++;
  }
  return result;
}
