import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  createWebBook, enqueueChapters, getBook, getParagraphs, getProgress, insertWebChapter,
  renameBook, setProgress, type QueueItem,
} from './db';

const item = (n: number): QueueItem => ({ sid: `c${n}`, sidx: n, title: `第${n}章` });

describe('網路書', () => {
  it('依網站順序插入，後面的章與閱讀進度往後移', async () => {
    await createWebBook('A', 'bookA');
    expect(await enqueueChapters('A', [item(10), item(11)])).toBe(2);
    await insertWebChapter('A', item(10), ['十']);
    await insertWebChapter('A', item(11), ['十一']);
    await setProgress({ title: 'A', chapter: 1, paragraph: 3 }); // 讀到第 11 章

    // 之後再下載更前面的第 5 章
    await enqueueChapters('A', [item(5)]);
    await insertWebChapter('A', item(5), ['五']);

    const book = (await getBook('A'))!;
    expect(book.toc.map((t) => t.title)).toEqual(['第5章', '第10章', '第11章']);
    expect(await getParagraphs('A', 0)).toEqual(['五']);
    expect(await getParagraphs('A', 2)).toEqual(['十一']);
    expect(await getProgress('A')).toEqual({ title: 'A', chapter: 2, paragraph: 3 });
    expect(book.source!.queue).toEqual([]);
    expect(book.source!.queueTotal).toBe(0);
  });

  it('已下載與已排隊的章不重複排入', async () => {
    await createWebBook('B', 'bookB');
    await enqueueChapters('B', [item(1), item(2)]);
    await insertWebChapter('B', item(1), ['一']);
    expect(await enqueueChapters('B', [item(1), item(2), item(3)])).toBe(1);
    const book = (await getBook('B'))!;
    expect(book.source!.queue.map((q) => q.sid)).toEqual(['c2', 'c3']);
    expect(book.source!.queueTotal).toBe(3);
  });

  it('改書名時章節與進度跟著搬', async () => {
    await createWebBook('C', 'bookC');
    await enqueueChapters('C', [item(1)]);
    await insertWebChapter('C', item(1), ['一']);
    await setProgress({ title: 'C', chapter: 0, paragraph: 0 });
    await renameBook('C', 'C（小說狂人）');
    expect(await getBook('C')).toBeUndefined();
    expect((await getBook('C（小說狂人）'))!.source!.bookId).toBe('bookC');
    expect(await getParagraphs('C（小說狂人）', 0)).toEqual(['一']);
    expect(await getProgress('C（小說狂人）')).toEqual({ title: 'C（小說狂人）', chapter: 0, paragraph: 0 });
  });
});
