import { describe, expect, it } from 'vitest';
import iconv from 'iconv-lite';
import { decodeText } from './decode';

const simplified = '第一章 开始\n他说这个时候我们还没有到家，她笑着看了我一眼。';
const traditional = '第一章 開始\n他說這個時候我們還沒有到家，她笑著看了我一眼。';

describe('decodeText', () => {
  it('UTF-8', () => {
    expect(decodeText(new TextEncoder().encode(traditional))).toBe(traditional);
  });
  it('UTF-8 with BOM', () => {
    const b = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(traditional)]);
    expect(decodeText(b)).toBe(traditional);
  });
  it('GBK 簡體', () => {
    expect(decodeText(new Uint8Array(iconv.encode(simplified, 'gbk')))).toBe(simplified);
  });
  it('Big5 繁體', () => {
    expect(decodeText(new Uint8Array(iconv.encode(traditional, 'big5')))).toBe(traditional);
  });
  it('UTF-16LE with BOM', () => {
    expect(decodeText(new Uint8Array(iconv.encode(traditional, 'utf16le', { addBOM: true })))).toBe(traditional);
  });
});
