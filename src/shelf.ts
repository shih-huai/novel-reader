import { deleteBook, getProgress, listBooks, saveBook, type Book } from './db';
import { decodeText } from './decode';
import { parseBook, titleFromFileName } from './parse';
import { exportBackup, importBackup } from './backup';
import { loadConverter } from './convert';
import { loadSettings } from './settings';
import { el, escapeHtml, openSheet, pickFiles, toast } from './ui';

export async function renderShelf(root: HTMLElement, openBook: (title: string) => void): Promise<void> {
  const view = el('div', 'shelf');
  const header = el('div', 'shelf-header', '<h1>書架</h1>');
  const backupBtn = el('button', 'btn', '備份');
  const importBtn = el('button', 'btn primary', '匯入 txt');
  header.append(backupBtn, importBtn);
  const list = el('ul', 'book-list');
  view.append(header, list);
  root.replaceChildren(view);

  const refresh = async () => {
    const books = await listBooks();
    const conv = loadSettings().toTraditional ? await loadConverter() : (s: string) => s;
    if (!books.length) {
      list.innerHTML =
        '<li class="empty">書架是空的。<br>按右上角 <strong>匯入 txt</strong>，從「檔案」App 選小說檔案，一次可以選很多本。</li>';
      return;
    }
    list.replaceChildren(...(await Promise.all(books.map((b) => bookItem(b, conv)))));
  };

  const bookItem = async (book: Book, conv: (s: string) => string) => {
    const li = el('li', 'book');
    const p = await getProgress(book.title);
    const at = p && book.toc[Math.min(p.chapter, book.toc.length - 1)];
    const sub = at ? `讀到：${conv(at.title)}` : '尚未開始';
    li.innerHTML = `<div class="book-title">${escapeHtml(conv(book.title))}</div>
      <div class="book-sub">${escapeHtml(sub)} · 共 ${book.toc.length} 章</div>`;
    onPressAndTap(
      li,
      () => openBook(book.title),
      async () => {
        if (!confirm(`刪除《${book.title}》？\n這本書的閱讀進度也會一起刪除。`)) return;
        await deleteBook(book.title);
        toast(`已刪除《${book.title}》`);
        refresh();
      },
    );
    return li;
  };

  importBtn.addEventListener('click', async () => {
    const files = await pickFiles('.txt,text/plain', true);
    if (!files.length) return;
    const existing = new Set((await listBooks()).map((b) => b.title));
    const added: string[] = [];
    const updated: string[] = [];
    for (const f of files) {
      try {
        const title = titleFromFileName(f.name);
        const text = decodeText(new Uint8Array(await f.arrayBuffer()));
        await saveBook(title, parseBook(text, title));
        (existing.has(title) ? updated : added).push(title);
      } catch (e) {
        toast(`《${f.name}》匯入失敗：${(e as Error).message}`, 4000);
      }
    }
    const parts = [];
    if (added.length) parts.push(`新增 ${added.length} 本`);
    if (updated.length) parts.push(`更新 ${updated.length} 本（進度保留）`);
    if (parts.length) toast(parts.join('，'));
    refresh();
  });

  backupBtn.addEventListener('click', () => {
    const { sheet, close } = openSheet();
    sheet.innerHTML = `<div class="sheet-head"><h3>備份</h3><button data-close>完成</button></div>
      <div class="row"><span>匯出閱讀進度與設定</span><button class="btn" data-export>匯出</button></div>
      <div class="row"><span>從備份檔還原</span><button class="btn" data-import>匯入</button></div>
      <p class="hint">備份只包含閱讀進度和閱讀設定，不含書的內容。匯出後選「儲存到檔案」存進 iCloud Drive。<br>
      還原時依書名對回書架上的書，所以請先把書重新匯入，再匯入備份。</p>`;
    sheet.querySelector('[data-close]')!.addEventListener('click', close);
    sheet.querySelector('[data-export]')!.addEventListener('click', () => exportBackup());
    sheet.querySelector('[data-import]')!.addEventListener('click', async () => {
      const [file] = await pickFiles('.json,application/json', false);
      if (!file) return;
      try {
        const r = await importBackup(file);
        close();
        const miss = r.unmatched.length ? `；${r.unmatched.length} 本不在書架上（${r.unmatched.slice(0, 3).join('、')}${r.unmatched.length > 3 ? '…' : ''}）` : '';
        toast(`已還原設定與 ${r.restored} 本書的進度${miss}`, 4500);
        refresh();
      } catch (e) {
        toast((e as Error).message);
      }
    });
  });

  await refresh();
}

/** 點一下開書；長按（0.55 秒）觸發另一個動作。 */
function onPressAndTap(node: HTMLElement, onTap: () => void, onLongPress: () => void): void {
  let timer = 0;
  let longPressed = false;
  let startX = 0;
  let startY = 0;
  const cancel = () => {
    clearTimeout(timer);
    node.classList.remove('pressing');
  };
  node.addEventListener('pointerdown', (e) => {
    longPressed = false;
    startX = e.clientX;
    startY = e.clientY;
    node.classList.add('pressing');
    timer = window.setTimeout(() => {
      longPressed = true;
      node.classList.remove('pressing');
      onLongPress();
    }, 550);
  });
  node.addEventListener('pointermove', (e) => {
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) cancel();
  });
  node.addEventListener('pointerup', cancel);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('contextmenu', (e) => e.preventDefault());
  node.addEventListener('click', () => {
    if (!longPressed) onTap();
  });
}
