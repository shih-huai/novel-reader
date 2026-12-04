import { getBook, getParagraphs, getProgress, setProgress, touchBook, type Book } from './db';
import { loadConverter } from './convert';
import { FONT_SIZE, LINE_HEIGHT, loadSettings, saveSettings, type Settings } from './settings';
import { el, escapeHtml, openSheet } from './ui';
import { bookUrl } from './czbooks';
import { onDownloadChange } from './downloader';
import { openWebBookSheet } from './webbook';

const GAP = 44; // 左右翻頁時欄與欄的間距

export async function renderReader(root: HTMLElement, title: string, back: () => void): Promise<void> {
  const book = await getBook(title);
  if (!book) return back();
  await touchBook(title);
  const saved = await getProgress(title);
  const r = new Reader(root, book, back);
  await r.openChapter(Math.min(saved?.chapter ?? 0, book.toc.length - 1), saved?.paragraph ?? 0);
}

class Reader {
  private settings: Settings = loadSettings();
  private conv: (s: string) => string = (s) => s;
  private chapter = 0;
  private paragraph = 0;
  private page = 0;
  private pages = 1;
  private paras: HTMLElement[] = [];

  private view = el('div', 'reader');
  private toolbar = el('div', 'toolbar');
  private body!: HTMLElement; // .scroll 或 .pager
  private content!: HTMLElement;
  private indicator = el('div', 'page-indicator');
  private saveTimer = 0;

  constructor(
    root: HTMLElement,
    private book: Book,
    private back: () => void,
  ) {
    this.toolbar.innerHTML = `<button data-back>‹ 書架</button><div class="title"></div>
      <button data-toc>目錄</button><button data-settings>Aa</button>`;
    this.toolbar.querySelector('[data-back]')!.addEventListener('click', () => {
      this.flushSave();
      this.back();
    });
    this.toolbar.querySelector('[data-toc]')!.addEventListener('click', () => this.showToc());
    this.toolbar.querySelector('[data-settings]')!.addEventListener('click', () => this.showSettings());
    root.replaceChildren(this.view);

    let resizeTimer = 0;
    const onResize = () => {
      if (!this.view.isConnected) return window.removeEventListener('resize', onResize);
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => this.relayout(), 150);
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && this.view.isConnected) this.flushSave();
    });

    // 網路書下載中：新章可能插在目前這章前面，依章節編號重新對位
    const off = onDownloadChange(async () => {
      if (!this.view.isConnected) return off();
      const fresh = await getBook(this.book.title);
      if (!fresh) return;
      const sid = this.book.toc[this.chapter]?.sid;
      this.book = fresh;
      if (sid) {
        const i = fresh.toc.findIndex((t) => t.sid === sid);
        if (i >= 0) this.chapter = i;
      }
      this.updateNav();
    });
  }

  private updateNav(): void {
    const last = this.book.toc.length - 1;
    this.content?.querySelectorAll<HTMLButtonElement>('[data-prev]').forEach((b) => (b.disabled = this.chapter === 0));
    this.content?.querySelectorAll<HTMLButtonElement>('[data-next]').forEach((b) => (b.disabled = this.chapter === last));
  }

  async openChapter(index: number, paragraph: number): Promise<void> {
    this.book = (await getBook(this.book.title)) ?? this.book;
    this.chapter = Math.max(0, Math.min(index, this.book.toc.length - 1));
    this.paragraph = paragraph;
    if (this.settings.toTraditional) this.conv = await loadConverter();
    else this.conv = (s) => s;
    const paragraphs = await getParagraphs(this.book.title, this.chapter);
    this.paragraph = Math.min(paragraph, Math.max(0, paragraphs.length - 1));
    this.build(paragraphs);
    this.saveNow();
  }

  // ---------- 畫面 ----------

  private build(paragraphs: string[]): void {
    const s = this.settings;
    const entry = this.book.toc[this.chapter];
    const c = this.conv;
    const last = this.book.toc.length - 1;
    const nav = (pos: string) => `<div class="chapter-nav ${pos}">
        <button data-prev ${this.chapter === 0 ? 'disabled' : ''}>‹ 上一章</button>
        <button data-next ${this.chapter === last ? 'disabled' : ''}>下一章 ›</button></div>`;

    this.content = el('article', 'content');
    this.content.style.setProperty('--font-size', `${s.fontSize}px`);
    this.content.style.setProperty('--line-height', String(s.lineHeight));
    this.content.innerHTML =
      nav('top') +
      (entry.volume ? `<p class="volume">${escapeHtml(c(entry.volume))}</p>` : '') +
      `<h2>${escapeHtml(c(entry.title))}</h2>` +
      paragraphs.map((p, i) => `<p data-i="${i}">${escapeHtml(c(p))}</p>`).join('') +
      nav('bottom');
    this.paras = Array.from(this.content.querySelectorAll<HTMLElement>('p[data-i]'));
    this.content.querySelectorAll('[data-prev]').forEach((b) => b.addEventListener('click', () => this.go(-1)));
    this.content.querySelectorAll('[data-next]').forEach((b) => b.addEventListener('click', () => this.go(1)));

    this.toolbar.querySelector('.title')!.textContent = `${c(this.book.title)} · ${c(entry.title)}`;
    this.body = el('div', s.mode === 'page' ? 'pager' : 'scroll');
    this.body.append(this.content);
    this.view.replaceChildren(this.body, this.toolbar);
    if (s.mode === 'page') {
      this.view.append(this.indicator);
      this.setupPager();
    } else {
      this.setupScroll();
    }
  }

  private go(delta: number): void {
    const next = this.chapter + delta;
    if (next < 0 || next >= this.book.toc.length) return;
    this.hideToolbar();
    this.openChapter(next, 0);
  }

  private toggleToolbar(): void {
    this.toolbar.classList.toggle('show');
  }
  private hideToolbar(): void {
    this.toolbar.classList.remove('show');
  }

  // ---------- 上下滑動 ----------

  private setupScroll(): void {
    const box = this.body;
    requestAnimationFrame(() => {
      const p = this.paras[this.paragraph];
      box.scrollTop = this.paragraph > 0 && p ? p.offsetTop - 12 : 0;
    });
    box.addEventListener('scroll', () => {
      this.hideToolbar();
      this.paragraph = this.firstVisibleInScroll();
      this.scheduleSave();
    }, { passive: true });
    box.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      this.toggleToolbar();
    });
  }

  private firstVisibleInScroll(): number {
    // 加上一點容差，和還原時的 offsetTop - 12 對齊，避免每次重開往回飄一段
    const top = this.body.scrollTop + 16;
    let lo = 0;
    let hi = this.paras.length - 1;
    let ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const p = this.paras[mid];
      if (p.offsetTop + p.offsetHeight > top) {
        ans = mid;
        hi = mid - 1;
      } else lo = mid + 1;
    }
    return ans;
  }

  // ---------- 左右翻頁 ----------

  private setupPager(): void {
    const box = this.body;
    requestAnimationFrame(() => {
      this.layoutColumns();
      this.showPage(this.paragraph > 0 ? this.pageOf(this.paragraph) : 0);
    });

    let sx = 0;
    let sy = 0;
    let swiped = false;
    box.addEventListener('touchstart', (e) => {
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      swiped = false;
    }, { passive: true });
    box.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
        swiped = true;
        this.turn(dx < 0 ? 1 : -1);
      }
    });
    box.addEventListener('click', (e) => {
      if (swiped) return void (swiped = false);
      if ((e.target as HTMLElement).closest('button')) return;
      const x = e.clientX / window.innerWidth;
      if (x < 0.3) this.turn(-1);
      else if (x > 0.7) this.turn(1);
      else this.toggleToolbar();
    });
  }

  private pageWidth(): number {
    return this.body.clientWidth;
  }

  private layoutColumns(): void {
    const w = this.pageWidth();
    this.content.style.width = `${w}px`;
    this.content.style.columnWidth = `${w}px`;
    this.content.style.columnGap = `${GAP}px`;
    this.content.style.transform = 'none';
    this.pages = Math.max(1, Math.round((this.content.scrollWidth + GAP) / (w + GAP)));
  }

  private pageOf(i: number): number {
    const p = this.paras[i];
    if (!p) return 0;
    const base = this.content.getBoundingClientRect().left;
    const rect = p.getClientRects()[0] ?? p.getBoundingClientRect();
    return Math.max(0, Math.min(this.pages - 1, Math.floor((rect.left - base + 1) / (this.pageWidth() + GAP))));
  }

  /** 這一頁開頭的段落：第一個從這頁（或之後）開始的段落。還原時會回到它開始的那頁，不會往回飄。 */
  private paragraphOnPage(page: number): number {
    let lo = 0;
    let hi = this.paras.length - 1;
    let ans = this.paras.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.pageOf(mid) >= page) {
        ans = mid;
        hi = mid - 1;
      } else lo = mid + 1;
    }
    return Math.max(0, ans);
  }

  private showPage(page: number): void {
    this.page = Math.max(0, Math.min(page, this.pages - 1));
    this.content.style.transform = `translateX(${-this.page * (this.pageWidth() + GAP)}px)`;
    this.indicator.textContent = `${this.page + 1} / ${this.pages}`;
  }

  /** 翻頁；到章頭或章尾就停住，換章要按按鈕 */
  private turn(delta: number): void {
    this.hideToolbar();
    const next = this.page + delta;
    if (next < 0 || next >= this.pages) return;
    this.showPage(next);
    this.paragraph = this.page === 0 ? 0 : this.paragraphOnPage(this.page);
    this.scheduleSave();
  }

  /** 字級、行距、螢幕大小改變後重新排版，停在同一段 */
  private relayout(): void {
    if (this.settings.mode !== 'page') return;
    const keep = this.paragraph;
    this.layoutColumns();
    this.showPage(keep > 0 ? this.pageOf(keep) : 0);
  }

  // ---------- 進度 ----------

  private scheduleSave(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.saveNow(), 400);
  }
  private flushSave(): void {
    clearTimeout(this.saveTimer);
    this.saveNow();
  }
  private saveNow(): void {
    setProgress({ title: this.book.title, chapter: this.chapter, paragraph: this.paragraph });
  }

  // ---------- 目錄 ----------

  private showToc(): void {
    this.hideToolbar();
    const { sheet, close } = openSheet(true);
    const c = this.conv;
    sheet.innerHTML = `<div class="sheet-head"><h3>${escapeHtml(c(this.book.title))}</h3><button data-close>關閉</button></div>`;
    sheet.querySelector('[data-close]')!.addEventListener('click', close);
    const list = el('ul', 'toc');
    let here: HTMLElement | null = null;
    this.book.toc.forEach((t, i) => {
      if (t.volume) list.append(el('li', 'vol', escapeHtml(c(t.volume))));
      const li = el('li');
      const b = el('button', i === this.chapter ? 'here' : '', `<span>${escapeHtml(c(t.title))}</span>`);
      if (i === this.chapter) {
        b.append(el('span', 'here-tag', '讀到這裡'));
        here = li;
      }
      b.addEventListener('click', () => {
        close();
        this.openChapter(i, 0);
      });
      li.append(b);
      list.append(li);
    });
    sheet.append(list);
    if (this.book.source) {
      const more = el('button', 'btn primary wide', '下載更多章節');
      more.addEventListener('click', () => {
        close();
        openWebBookSheet(() => {}, bookUrl(this.book.source!.bookId));
      });
      sheet.append(more);
    }
    requestAnimationFrame(() => (here as HTMLElement | null)?.scrollIntoView({ block: 'center' }));
  }

  // ---------- 設定 ----------

  private showSettings(): void {
    this.hideToolbar();
    const { sheet, close } = openSheet();
    const draw = () => {
      const s = this.settings;
      const seg = (key: string, opts: [string, string][], cur: string) =>
        `<div class="seg">${opts.map(([v, label]) => `<button data-${key}="${v}" class="${v === cur ? 'on' : ''}">${label}</button>`).join('')}</div>`;
      sheet.innerHTML = `<div class="sheet-head"><h3>閱讀設定</h3><button data-close>完成</button></div>
        <div class="row"><span>字級</span><button class="step" data-font="-1">−</button><span class="value">${s.fontSize}</span><button class="step" data-font="1">＋</button></div>
        <div class="row"><span>行距</span><button class="step" data-lh="-1">−</button><span class="value">${s.lineHeight.toFixed(1)}</span><button class="step" data-lh="1">＋</button></div>
        <div class="row"><span>背景</span>${seg('theme', [['day', '白天'], ['sepia', '羊皮紙'], ['night', '夜間']], s.theme)}</div>
        <div class="row"><span>簡體轉繁體</span>${seg('conv', [['off', '關'], ['on', '開']], s.toTraditional ? 'on' : 'off')}</div>
        <div class="row"><span>翻頁方式</span>${seg('mode', [['scroll', '上下滑動'], ['page', '左右翻頁']], s.mode)}</div>`;
      sheet.querySelector('[data-close]')!.addEventListener('click', close);
      sheet.querySelectorAll<HTMLElement>('[data-font]').forEach((b) =>
        b.addEventListener('click', () => this.update({ fontSize: s.fontSize + Number(b.dataset.font) * FONT_SIZE.step }, draw)));
      sheet.querySelectorAll<HTMLElement>('[data-lh]').forEach((b) =>
        b.addEventListener('click', () => this.update({ lineHeight: Math.round((s.lineHeight + Number(b.dataset.lh) * LINE_HEIGHT.step) * 10) / 10 }, draw)));
      sheet.querySelectorAll<HTMLElement>('[data-theme]').forEach((b) =>
        b.addEventListener('click', () => this.update({ theme: b.dataset.theme as Settings['theme'] }, draw)));
      sheet.querySelectorAll<HTMLElement>('[data-conv]').forEach((b) =>
        b.addEventListener('click', () => this.update({ toTraditional: b.dataset.conv === 'on' }, draw)));
      sheet.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) =>
        b.addEventListener('click', () => this.update({ mode: b.dataset.mode as Settings['mode'] }, draw)));
    };
    draw();
  }

  private async update(patch: Partial<Settings>, redraw: () => void): Promise<void> {
    const next = { ...this.settings, ...patch };
    next.fontSize = Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, next.fontSize));
    next.lineHeight = Math.min(LINE_HEIGHT.max, Math.max(LINE_HEIGHT.min, next.lineHeight));
    const needsRebuild = next.mode !== this.settings.mode || next.toTraditional !== this.settings.toTraditional;
    this.settings = next;
    saveSettings(next);
    redraw();
    if (needsRebuild) {
      await this.openChapter(this.chapter, this.paragraph);
    } else if (patch.fontSize !== undefined || patch.lineHeight !== undefined) {
      this.content.style.setProperty('--font-size', `${next.fontSize}px`);
      this.content.style.setProperty('--line-height', String(next.lineHeight));
      if (next.mode === 'page') this.relayout();
      else this.paras[this.paragraph]?.scrollIntoView();
    }
  }
}
