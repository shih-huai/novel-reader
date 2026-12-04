// 書源：小說狂人（czbooks.net）。解析網址、目錄頁、章節頁。

export const SITE_NAME = '小說狂人';

export interface SiteChapter {
  /** 網站上的章節編號，例如 u4jcb */
  id: string;
  /** 在網站目錄中的位置（從 0 起） */
  index: number;
  title: string;
  /** 這章之前的卷名（只在每卷第一章有值；整本只有一種卷名時不標） */
  volume?: string;
}

export interface SiteToc {
  bookId: string;
  title: string;
  chapters: SiteChapter[];
}

const URL_RE = /czbooks\.net\/n\/([A-Za-z0-9]+)(?:\/([A-Za-z0-9]+))?/;

export function parseCzbooksUrl(input: string): { bookId: string; chapterId?: string } | null {
  const m = input.trim().match(URL_RE);
  if (!m) return null;
  return m[2] ? { bookId: m[1], chapterId: m[2] } : { bookId: m[1] };
}

export const bookUrl = (bookId: string) => `https://czbooks.net/n/${bookId}`;
export const chapterUrl = (bookId: string, chapterId: string) => `https://czbooks.net/n/${bookId}/${chapterId}`;

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const clean = (s: string) => s.replace(/[\s　]+/g, ' ').trim();

export function parseToc(html: string, bookId: string): SiteToc {
  const doc = parse(html);
  const list = doc.querySelector('#chapter-list');
  if (!list) throw new Error('找不到目錄，網站版面可能改了');
  const title = clean(doc.querySelector('h1.title')?.textContent ?? '').replace(/^《(.*)》$/, '$1') || bookId;

  const linkRe = new RegExp(`/n/${bookId}/([A-Za-z0-9]+)`);
  const chapters: SiteChapter[] = [];
  const volumes = new Set<string>();
  let pendingVolume: string | undefined;
  for (const li of Array.from(list.querySelectorAll('li'))) {
    if (li.classList.contains('volume')) {
      pendingVolume = clean(li.textContent ?? '') || undefined;
      if (pendingVolume) volumes.add(pendingVolume);
      continue;
    }
    const a = li.querySelector('a[href]');
    const id = a?.getAttribute('href')?.match(linkRe)?.[1];
    if (!a || !id) continue;
    const ch: SiteChapter = { id, index: chapters.length, title: clean(a.textContent ?? '') || `第 ${chapters.length + 1} 章` };
    if (pendingVolume) ch.volume = pendingVolume;
    pendingVolume = undefined;
    chapters.push(ch);
  }
  if (volumes.size <= 1) for (const c of chapters) delete c.volume;
  return { bookId, title, chapters };
}

const SKIP = new Set(['DIV', 'SCRIPT', 'STYLE', 'INS', 'IFRAME', 'NOSCRIPT', 'ASIDE']);

/** 章節頁 → 段落。內文以 <br> 分段，夾在中間的廣告區塊略過。 */
export function parseChapter(html: string): string[] {
  const content = parse(html).querySelector('div.content');
  if (!content) throw new Error('找不到章節內文，網站版面可能改了');
  let text = '';
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) text += child.textContent ?? '';
      else if (child.nodeType === 1) {
        const tag = (child as Element).tagName;
        if (tag === 'BR') text += '\n';
        else if (tag === 'P') {
          text += '\n';
          walk(child);
          text += '\n';
        } else if (!SKIP.has(tag)) walk(child);
      }
    }
  };
  walk(content);
  return text
    .split('\n')
    .map((l) => l.replace(/^[\s　]+|[\s　]+$/g, ''))
    .filter((l) => l.length > 0);
}
