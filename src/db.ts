// 手機本機儲存（IndexedDB）：書、章、閱讀進度。
import type { Chapter } from './parse';

export interface TocEntry {
  title: string;
  volume?: string;
}

export interface Book {
  title: string;
  toc: TocEntry[];
  importedAt: number;
  lastReadAt: number;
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
