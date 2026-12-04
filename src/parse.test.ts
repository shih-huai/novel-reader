import { describe, expect, it } from 'vitest';
import { parseBook, titleFromFileName } from './parse';

const longPreface = '這是一本書的簡介，'.repeat(8);

describe('parseBook', () => {
  it('依「第X章」分章，章內容完整保留', () => {
    const ch = parseBook('第一章 開始\n他走了。\n她笑了。\n第二章 結束\n完。', '書');
    expect(ch.map((c) => c.title)).toEqual(['第一章 開始', '第二章 結束']);
    expect(ch[0].paragraphs).toEqual(['他走了。', '她笑了。']);
  });

  it('支援阿拉伯數字、全形數字、回與節', () => {
    const ch = parseBook('第1章 a\nx\n第２回 b\ny\n第十節 c\nz', '書');
    expect(ch).toHaveLength(3);
  });

  it('沒有章節標題：整本一章，以書名當標題，不切分', () => {
    const body = Array.from({ length: 3000 }, (_, i) => `第 ${i} 行文字，很長的內容。`).join('\n');
    const ch = parseBook(body, '短篇');
    expect(ch).toHaveLength(1);
    expect(ch[0].title).toBe('短篇');
    expect(ch[0].paragraphs).toHaveLength(3000);
  });

  it('第一章前的長文字成為「前言」', () => {
    const ch = parseBook(`${longPreface}\n第一章 a\nx`, '書');
    expect(ch[0].title).toBe('前言');
    expect(ch[1].title).toBe('第一章 a');
  });

  it('第一章前太短的文字略過', () => {
    const ch = parseBook('作者：某人\n第一章 a\nx', '書');
    expect(ch.map((c) => c.title)).toEqual(['第一章 a']);
  });

  it('卷只當分隔標題，標在該卷第一章；卷名後的文字併進下一章開頭', () => {
    const ch = parseBook('第一卷 少年\n本卷講少年。\n第一章 a\nx\n第二章 b\ny\n第二卷 青年\n第三章 c\nz', '書');
    expect(ch.map((c) => c.title)).toEqual(['第一章 a', '第二章 b', '第三章 c']);
    expect(ch[0].volume).toBe('第一卷 少年');
    expect(ch[0].paragraphs).toEqual(['本卷講少年。', 'x']);
    expect(ch[1].volume).toBeUndefined();
    expect(ch[2].volume).toBe('第二卷 青年');
  });

  it('正文中以「第X章」開頭的長句不當標題', () => {
    const line = '第一章裡他說過的話，到現在我還記得清清楚楚，那天的雨下得很大，大家都沒有帶傘。';
    const ch = parseBook(`第一章 a\n${line}`, '書');
    expect(ch).toHaveLength(1);
    expect(ch[0].paragraphs).toEqual([line]);
  });

  it('去掉全形空白縮排與空行', () => {
    const ch = parseBook('第一章 a\r\n\r\n　　他來了。\r\n', '書');
    expect(ch[0].paragraphs).toEqual(['他來了。']);
  });
});

describe('titleFromFileName', () => {
  it('去掉副檔名', () => {
    expect(titleFromFileName('斗破蒼穹.txt')).toBe('斗破蒼穹');
    expect(titleFromFileName('a.b.txt')).toBe('a.b');
  });
});
