// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { parseChapter, parseCzbooksUrl, parseToc } from './czbooks';

// 仿照網站結構的假資料（不含真實小說內容）
const tocHtml = (volumes: string[]) => `<html><body>
  <ul class="nav"><li class="title">熱門搜尋</li></ul>
  <div><h1 class="title">《測試之書》</h1><span class = "author">作者</span></div>
  <ul class="nav chapter-list" id="chapter-list">
    <li class = "volume">${volumes[0]}</li>
    <li class=""><a href="//czbooks.net/n/abc12/c1"><span class="chapter-name">第1章 開始</span></a></li>
    <li class=""><a href="//czbooks.net/n/abc12/c2"><span class="chapter-name">第2章 　相遇 </span></a></li>
    <li class = "volume">${volumes[1]}</li>
    <li class=""><a href="//czbooks.net/n/abc12/c3"><span class="chapter-name">第3章 離別</span></a></li>
    <li class=""><a href="//czbooks.net/n/other/x9"><span class="chapter-name">別本書的連結</span></a></li>
  </ul></body></html>`;

describe('parseCzbooksUrl', () => {
  it('目錄頁與章節頁網址', () => {
    expect(parseCzbooksUrl('https://czbooks.net/n/ul6pe')).toEqual({ bookId: 'ul6pe' });
    expect(parseCzbooksUrl('https://czbooks.net/n/ul6pe/u4jcb')).toEqual({ bookId: 'ul6pe', chapterId: 'u4jcb' });
    expect(parseCzbooksUrl('czbooks.net/n/ul6pe#chapter-list')).toEqual({ bookId: 'ul6pe' });
    expect(parseCzbooksUrl(' //czbooks.net/n/ul6pe/u4jcb?x=1 ')).toEqual({ bookId: 'ul6pe', chapterId: 'u4jcb' });
  });
  it('其他網站回傳 null', () => {
    expect(parseCzbooksUrl('https://example.com/n/ul6pe')).toBeNull();
  });
});

describe('parseToc', () => {
  it('書名去掉書名號，依序列出章節與網站位置', () => {
    const toc = parseToc(tocHtml(['第一卷', '第二卷']), 'abc12');
    expect(toc.title).toBe('測試之書');
    expect(toc.chapters.map((c) => [c.id, c.index, c.title])).toEqual([
      ['c1', 0, '第1章 開始'],
      ['c2', 1, '第2章 相遇'],
      ['c3', 2, '第3章 離別'],
    ]);
  });
  it('多種卷名時標在每卷第一章', () => {
    const toc = parseToc(tocHtml(['第一卷', '第二卷']), 'abc12');
    expect(toc.chapters.map((c) => c.volume)).toEqual(['第一卷', undefined, '第二卷']);
  });
  it('整本只有一種卷名（例如「正文卷」）就不標', () => {
    const toc = parseToc(tocHtml(['正文卷', '正文卷']), 'abc12');
    expect(toc.chapters.every((c) => c.volume === undefined)).toBe(true);
  });
  it('沒有目錄時報錯', () => {
    expect(() => parseToc('<html></html>', 'abc12')).toThrow('找不到目錄');
  });
});

describe('parseChapter', () => {
  it('以 <br> 分段，去掉縮排、空行與夾在中間的廣告', () => {
    const html = `<div class="chapter-detail"><h1 class="name">《書》第一章</h1>
      <div class = "content">第一段文字。<br />
<br />
　第二段文字。<br />
<div class="sitemaji_interscroller"><script>ad()</script>廣告</div>
<br />
　第三段文字。<br /><br /></div></div>`;
    expect(parseChapter(html)).toEqual(['第一段文字。', '第二段文字。', '第三段文字。']);
  });
  it('也接受 <p> 分段', () => {
    expect(parseChapter('<div class="content"><p>甲</p><p>乙</p></div>')).toEqual(['甲', '乙']);
  });
  it('沒有內文時報錯', () => {
    expect(() => parseChapter('<html></html>')).toThrow('找不到章節內文');
  });
});
