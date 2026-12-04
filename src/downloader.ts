// 網路書下載器：依序下載各本網路書佇列裡的章，一章間隔約 1 秒。
// 中斷（關掉 App、沒網路）後，下次打開或回到畫面時從沒抓完的章接著抓。
import { PROXY_URL } from './config';
import { chapterUrl, parseChapter } from './czbooks';
import { insertWebChapter, listBooks, type Book } from './db';

const GAP_MS = 1000;
const RETRIES = 3;

let running = false;
let lastError = '';
const listeners = new Set<() => void>();

export function onDownloadChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const emit = () => listeners.forEach((fn) => fn());

export const isDownloading = () => running;
export const downloadError = () => lastError;

export async function fetchHtml(url: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${PROXY_URL}/?url=${encodeURIComponent(url)}`);
  } catch {
    throw new Error('連不上代抓伺服器，請確認網路');
  }
  if (!res.ok) throw new Error(res.status === 403 || res.status === 503 ? `網站拒絕存取（${res.status}）` : `網站回應錯誤（${res.status}）`);
  return res.text();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchWithRetry(url: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchHtml(url);
    } catch (e) {
      if (attempt >= RETRIES) throw e;
      await sleep(2000 * attempt);
    }
  }
}

// 下載時讓螢幕保持亮著（iOS 16.4 以上支援）
let wakeLock: WakeLockSentinel | null = null;
async function holdScreen(on: boolean) {
  try {
    if (on && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock?.request('screen');
      wakeLock?.addEventListener('release', () => (wakeLock = null));
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    /* 不支援就算了 */
  }
}

const nextBook = async (): Promise<Book | undefined> => (await listBooks()).find((b) => b.source?.queue.length);

/** 開始（或繼續）下載。已在下載中就什麼都不做。 */
export async function startDownloads(): Promise<void> {
  if (running) return;
  if (!(await nextBook())) return;
  running = true;
  lastError = '';
  emit();
  await holdScreen(true);
  try {
    for (let book = await nextBook(); book; book = await nextBook()) {
      const item = book.source!.queue[0];
      const html = await fetchWithRetry(chapterUrl(book.source!.bookId, item.sid));
      const paragraphs = parseChapter(html);
      // 下載期間書可能被刪除或改名，以書號重新找一次
      const current = (await listBooks()).find((b) => b.source?.bookId === book!.source!.bookId);
      if (current) await insertWebChapter(current.title, item, paragraphs);
      emit();
      await sleep(GAP_MS);
    }
  } catch (e) {
    lastError = (e as Error).message;
  } finally {
    running = false;
    await holdScreen(false);
    emit();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (running) holdScreen(true);
    else startDownloads();
  }
});
