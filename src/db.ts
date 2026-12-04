// 手機本機儲存（IndexedDB）：書、章、閱讀進度。
import type { Chapter } from './parse';

export interface TocEntry {
  title: string;
  volume?: string;
  /** 網路書：網站上的章節編號 */
  sid?: string;
  /** 網路書：在網站目錄中的位置，用來決定新章插在哪 */
  sidx?: number;
}

/** 網路書排隊等下載的一章 */
export interface QueueItem {
  sid: string;
  sidx: number;
  title: string;
  volume?: string;
}

export interface WebSource {
  site: 'czbooks';
  bookId: string;
  /** 還沒下載的章，依網站順序 */
  queue: QueueItem[];
  /** 這一輪下載總共排了幾章（顯示「37 / 200」用），佇列清空時歸零 */
  queueTotal: number;
}

export interface Book {
  title: string;
  toc: TocEntry[];
  importedAt: number;
  lastReadAt: number;
  /** 只有網路書有 */
  source?: WebSource;
}

export interface Progress {
  title: string;
  chapter: number;
  paragraph: number;
}

interface ChapterRecord {
  book: string;
  index: number;
  paragraphs: string[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('novel-reader', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('books', { keyPath: 'title' });
      db.createObjectStore('chapters', { keyPath: ['book', 'index'] });
      db.createObjectStore('progress', { keyPath: 'title' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function result<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const chaptersOf = (title: string) => IDBKeyRange.bound([title, 0], [title, Infinity]);

export async function listBooks(): Promise<Book[]> {
  const db = await open();
  const books = await result(db.transaction('books').objectStore('books').getAll() as IDBRequest<Book[]>);
  return books.sort((a, b) => b.lastReadAt - a.lastReadAt);
}

export async function getBook(title: string): Promise<Book | undefined> {
  const db = await open();
  return result(db.transaction('books').objectStore('books').get(title));
}

/** 匯入一本書。書名相同就換上新內容，閱讀進度保留。 */
export async function saveBook(title: string, chapters: Chapter[]): Promise<void> {
  const db = await open();
  const tx = db.transaction(['books', 'chapters'], 'readwrite');
  const now = Date.now();
  const chapterStore = tx.objectStore('chapters');
  chapterStore.delete(chaptersOf(title));
  chapters.forEach((c, index) => {
    const rec: ChapterRecord = { book: title, index, paragraphs: c.paragraphs };
    chapterStore.put(rec);
  });
  const book: Book = {
    title,
    toc: chapters.map((c) => (c.volume ? { title: c.title, volume: c.volume } : { title: c.title })),
    importedAt: now,
    lastReadAt: now,
  };
  tx.objectStore('books').put(book);
  await done(tx);
}

export async function getParagraphs(title: string, index: number): Promise<string[]> {
  const db = await open();
  const rec = await result(db.transaction('chapters').objectStore('chapters').get([title, index]) as IDBRequest<ChapterRecord | undefined>);
  return rec?.paragraphs ?? [];
}

export async function deleteBook(title: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(['books', 'chapters', 'progress'], 'readwrite');
  tx.objectStore('books').delete(title);
  tx.objectStore('chapters').delete(chaptersOf(title));
  tx.objectStore('progress').delete(title);
  await done(tx);
}

export async function touchBook(title: string): Promise<void> {
  const db = await open();
  const tx = db.transaction('books', 'readwrite');
  const store = tx.objectStore('books');
  const book = await result(store.get(title) as IDBRequest<Book | undefined>);
  if (book) store.put({ ...book, lastReadAt: Date.now() });
  await done(tx);
}

export async function getProgress(title: string): Promise<Progress | undefined> {
  const db = await open();
  return result(db.transaction('progress').objectStore('progress').get(title));
}

export async function setProgress(p: Progress): Promise<void> {
  const db = await open();
  const tx = db.transaction('progress', 'readwrite');
  tx.objectStore('progress').put(p);
  await done(tx);
}

export async function allProgress(): Promise<Progress[]> {
  const db = await open();
  return result(db.transaction('progress').objectStore('progress').getAll() as IDBRequest<Progress[]>);
}

// ---------- 網路書 ----------

export async function findWebBook(bookId: string): Promise<Book | undefined> {
  return (await listBooks()).find((b) => b.source?.bookId === bookId);
}

export async function createWebBook(title: string, bookId: string): Promise<Book> {
  const db = await open();
  const now = Date.now();
  const book: Book = {
    title,
    toc: [],
    importedAt: now,
    lastReadAt: now,
    source: { site: 'czbooks', bookId, queue: [], queueTotal: 0 },
  };
  const tx = db.transaction('books', 'readwrite');
  tx.objectStore('books').put(book);
  await done(tx);
  return book;
}

/** 把章排進下載佇列；已下載或已在佇列的跳過。回傳實際新排入的章數。 */
export async function enqueueChapters(title: string, items: QueueItem[]): Promise<number> {
  const db = await open();
  const tx = db.transaction('books', 'readwrite');
  const store = tx.objectStore('books');
  const book = await result(store.get(title) as IDBRequest<Book | undefined>);
  if (!book?.source) return 0;
  const have = new Set([...book.toc.map((t) => t.sid), ...book.source.queue.map((q) => q.sid)]);
  const fresh = items.filter((i) => !have.has(i.sid));
  book.source.queue = [...book.source.queue, ...fresh].sort((a, b) => a.sidx - b.sidx);
  book.source.queueTotal += fresh.length;
  store.put(book);
  await done(tx);
  return fresh.length;
}

/** 下載好一章：依網站順序插進書裡，後面的章往後移，閱讀進度跟著移，並移出佇列。 */
export async function insertWebChapter(title: string, item: QueueItem, paragraphs: string[]): Promise<void> {
  const db = await open();
  const tx = db.transaction(['books', 'chapters', 'progress'], 'readwrite');
  const books = tx.objectStore('books');
  const chapters = tx.objectStore('chapters');
  const progress = tx.objectStore('progress');
  const book = await result(books.get(title) as IDBRequest<Book | undefined>);
  if (!book?.source) return;

  book.source.queue = book.source.queue.filter((q) => q.sid !== item.sid);
  if (!book.source.queue.length) book.source.queueTotal = 0;

  if (!book.toc.some((t) => t.sid === item.sid)) {
    let pos = book.toc.findIndex((t) => (t.sidx ?? Infinity) > item.sidx);
    if (pos < 0) pos = book.toc.length;
    for (let i = book.toc.length - 1; i >= pos; i--) {
      const rec = await result(chapters.get([title, i]) as IDBRequest<ChapterRecord | undefined>);
      if (rec) chapters.put({ ...rec, index: i + 1 });
    }
    const rec: ChapterRecord = { book: title, index: pos, paragraphs };
    chapters.put(rec);
    const entry: TocEntry = { title: item.title, sid: item.sid, sidx: item.sidx };
    if (item.volume) entry.volume = item.volume;
    book.toc.splice(pos, 0, entry);
    const p = await result(progress.get(title) as IDBRequest<Progress | undefined>);
    if (p && book.toc.length > 1 && p.chapter >= pos) progress.put({ ...p, chapter: p.chapter + 1 });
  }
  books.put(book);
  await done(tx);
}

/** 改書名（txt 書與網路書撞名時，網路書讓位） */
export async function renameBook(from: string, to: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(['books', 'chapters', 'progress'], 'readwrite');
  const books = tx.objectStore('books');
  const chapters = tx.objectStore('chapters');
  const progress = tx.objectStore('progress');
  const book = await result(books.get(from) as IDBRequest<Book | undefined>);
  if (!book) return;
  const recs = await result(chapters.getAll(chaptersOf(from)) as IDBRequest<ChapterRecord[]>);
  const p = await result(progress.get(from) as IDBRequest<Progress | undefined>);
  chapters.delete(chaptersOf(from));
  for (const r of recs) chapters.put({ ...r, book: to });
  books.delete(from);
  books.put({ ...book, title: to });
  if (p) {
    progress.delete(from);
    progress.put({ ...p, title: to });
  }
  await done(tx);
}
