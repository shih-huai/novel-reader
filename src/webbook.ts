// 「加入網路書」與「下載更多章節」的面板。
import { bookUrl, parseCzbooksUrl, parseToc, SITE_NAME, type SiteToc } from './czbooks';
import { createWebBook, enqueueChapters, findWebBook, getBook, type Book, type QueueItem } from './db';
import { fetchHtml, startDownloads } from './downloader';
import { escapeHtml, openSheet, toast } from './ui';

const DEFAULT_COUNT = 200;

/** 網路書的書名：和書架上別的書撞名時加上「（小說狂人）」 */
async function webTitle(siteTitle: string): Promise<string> {
  if (!(await getBook(siteTitle))) return siteTitle;
  const base = `${siteTitle}（${SITE_NAME}）`;
  let name = base;
  for (let n = 2; await getBook(name); n++) name = `${base}${n}`;
  return name;
}

export function openWebBookSheet(onQueued: () => void, prefillUrl = ''): void {
  const { sheet, close } = openSheet(true);
  sheet.classList.add('webbook');
  sheet.innerHTML = `<div class="sheet-head"><h3>加入網路書</h3><button data-close>關閉</button></div>
    <div class="url-row">
      <input type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false"
        placeholder="貼上${SITE_NAME}的目錄或章節網址" />
      <button class="btn primary" data-load>讀取目錄</button>
    </div>
    <p class="hint" data-status>支援 czbooks.net 的目錄頁或任一章的網址。</p>
    <div class="pick" hidden></div>`;
  const input = sheet.querySelector('input')!;
  const status = sheet.querySelector<HTMLElement>('[data-status]')!;
  const pick = sheet.querySelector<HTMLElement>('.pick')!;
  sheet.querySelector('[data-close]')!.addEventListener('click', close);
  input.value = prefillUrl;

  const load = async () => {
    const parsed = parseCzbooksUrl(input.value);
    if (!parsed) {
      status.textContent = `看不懂這個網址，請貼${SITE_NAME}（czbooks.net/n/…）的網址。`;
      return;
    }
    status.textContent = '讀取目錄中…';
    pick.hidden = true;
    try {
      const toc = parseToc(await fetchHtml(bookUrl(parsed.bookId)), parsed.bookId);
      const existing = await findWebBook(parsed.bookId);
      showPicker(toc, existing, parsed.chapterId);
    } catch (e) {
      status.textContent = `讀取失敗：${(e as Error).message}`;
    }
  };
  sheet.querySelector('[data-load]')!.addEventListener('click', load);
  input.addEventListener('keydown', (e) => e.key === 'Enter' && load());

  const showPicker = (toc: SiteToc, existing: Book | undefined, chapterId?: string) => {
    const have = new Set([...(existing?.toc.map((t) => t.sid) ?? []), ...(existing?.source?.queue.map((q) => q.sid) ?? [])]);
    const lastHave = Math.max(-1, ...(existing?.toc.map((t) => t.sidx ?? -1) ?? []));
    let start = chapterId ? Math.max(0, toc.chapters.findIndex((c) => c.id === chapterId)) : Math.min(lastHave + 1, toc.chapters.length - 1);
    let count = DEFAULT_COUNT;

    status.textContent = existing
      ? `《${existing.title}》已在書架上，已下載 ${existing.toc.length} 章；新下載的章會併進同一本書。`
      : `《${toc.title}》，網站上共 ${toc.chapters.length} 章。`;
    pick.hidden = false;
    pick.innerHTML = `<div class="row"><span>下載章數</span>
        <button class="step" data-count="-50">−</button>
        <input class="count" type="number" inputmode="numeric" min="1" value="${count}" />
        <button class="step" data-count="50">＋</button></div>
      <p class="hint" data-range></p>
      <button class="btn primary wide" data-go>開始下載</button>
      <p class="hint">點下面的章節，選擇從哪一章開始。</p>
      <ul class="toc"></ul>`;
    const countInput = pick.querySelector<HTMLInputElement>('.count')!;
    const rangeText = pick.querySelector<HTMLElement>('[data-range]')!;
    const goBtn = pick.querySelector<HTMLButtonElement>('[data-go]')!;
    const list = pick.querySelector('ul')!;

    const items = () =>
      toc.chapters.slice(start, start + count).filter((c) => !have.has(c.id));
    const render = () => {
      const end = Math.min(start + count, toc.chapters.length) - 1;
      const todo = items().length;
      const skip = end - start + 1 - todo;
      rangeText.innerHTML = `從「${escapeHtml(toc.chapters[start].title)}」到「${escapeHtml(toc.chapters[end].title)}」，
        要下載 <strong>${todo}</strong> 章${skip ? `（${skip} 章已下載，會跳過）` : ''}。`;
      goBtn.disabled = todo === 0;
      list.querySelectorAll('button').forEach((b, i) => {
        b.classList.toggle('here', i === start);
        b.classList.toggle('in-range', i > start && i <= end);
      });
    };

    list.innerHTML = toc.chapters
      .map((c) => `<li>${c.volume ? `<div class="vol">${escapeHtml(c.volume)}</div>` : ''}<button>
        <span>${escapeHtml(c.title)}</span>${have.has(c.id) ? '<span class="here-tag">已下載</span>' : ''}</button></li>`)
      .join('');
    list.querySelectorAll('button').forEach((b, i) =>
      b.addEventListener('click', () => {
        start = i;
        render();
      }),
    );
    const setCount = (n: number) => {
      count = Math.max(1, Math.min(toc.chapters.length, Math.round(n) || 1));
      countInput.value = String(count);
      render();
    };
    pick.querySelectorAll<HTMLElement>('[data-count]').forEach((b) =>
      b.addEventListener('click', () => setCount(count + Number(b.dataset.count))),
    );
    countInput.addEventListener('change', () => setCount(Number(countInput.value)));

    goBtn.addEventListener('click', async () => {
      goBtn.disabled = true;
      const book = existing ?? (await createWebBook(await webTitle(toc.title), toc.bookId));
      const queue: QueueItem[] = items().map((c) => {
        const q: QueueItem = { sid: c.id, sidx: c.index, title: c.title };
        if (c.volume) q.volume = c.volume;
        return q;
      });
      const added = await enqueueChapters(book.title, queue);
      close();
      toast(`開始下載《${book.title}》${added} 章，下載時請讓閱讀器留在前景`, 3500);
      onQueued();
      startDownloads();
    });

    render();
    requestAnimationFrame(() => list.querySelectorAll('button')[start]?.scrollIntoView({ block: 'center' }));
  };

  if (prefillUrl) load();
  else setTimeout(() => input.focus(), 50);
}
