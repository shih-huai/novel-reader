// 把 txt 的位元組解成文字：自動判斷 UTF-8 / UTF-16 / GB18030(GBK) / Big5。

// 中文裡最常見的字（簡繁都列），用來判斷哪種解碼「看起來像中文」。
const COMMON = new Set(
  Array.from(
    '的一是不了在人有我他她你这這个個们們中来來上大为為和国國地到以说說时時要就出会會可也对對' +
      '生能而子那得于於着著下自之年过過发發后後作里裡用道行所然家种種事成方多经經么麼去法学學' +
      '如都同现現当當没沒动動面起看定天分还還进進好小部其些主样樣理心本前开開但因只从從想实實' +
      '眼头頭手声聲话話走门門把听聽笑问問身女气氣',
  ),
);

function score(text: string): number {
  let s = 0;
  const sample = text.length > 200_000 ? text.slice(0, 200_000) : text;
  for (const ch of sample) {
    if (ch === '�') s -= 20;
    else if (COMMON.has(ch)) s += 1;
  }
  return s;
}

export function decodeText(bytes: Uint8Array): string {
  // BOM
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));

  // 合法的 UTF-8 就直接用
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    /* 不是 UTF-8，往下試 */
  }

  const candidates = ['gb18030', 'big5'].map((label) => {
    const text = new TextDecoder(label).decode(bytes);
    return { text, s: score(text) };
  });
  candidates.sort((a, b) => b.s - a.s);
  return candidates[0].text;
}
