// 把一本 txt 的文字切成「章」。規則見 GLOSSARY.md：
// - 一章完整不切；整本沒有章節標題就整本一章
// - 卷只當目錄分隔標題；卷名後、下一章前的文字併進下一章開頭
// - 第一章前的文字成為「前言」，太短就略過

export interface Chapter {
  title: string;
  /** 這章之前出現的卷名（只在每卷的第一章有值） */
  volume?: string;
  paragraphs: string[];
}

const NUM = '[0-9０-９零〇一二三四五六七八九十百千万萬两兩壹贰貳叁參肆伍陆陸柒捌玖拾佰仟]+';
const CHAPTER_RE = new RegExp(
  `^(第${NUM}[章回节節话話集幕]|(序章|楔子|引子|尾声|尾聲|后记|後記|番外)(?![的了])).*$`,
);
const VOLUME_RE = new RegExp(`^(第${NUM}[卷部]|卷${NUM})`);
const MAX_HEADING_LEN = 40;
const MIN_PREFACE_CHARS = 50;

/** 標題不會是完整句子：含句號、或以逗號類結尾的就當正文 */
function looksLikeHeading(line: string): boolean {
  return line.length <= MAX_HEADING_LEN && !line.includes('。') && !/[，,；;：:]$/.test(line);
}

function cleanLine(line: string): string {
  return line.replace(/^[\s　﻿]+|[\s　]+$/g, '');
}

export function parseBook(text: string, bookTitle: string): Chapter[] {
  const lines = text.split(/\r\n|\r|\n/).map(cleanLine).filter((l) => l.length > 0);

  const chapters: Chapter[] = [];
  let preface: string[] = [];
  let current: Chapter | null = null;
  let pendingVolume: string | undefined;
  let carried: string[] = []; // 卷名之後、下一章之前的文字

  for (const line of lines) {
    const short = looksLikeHeading(line);
    if (short && VOLUME_RE.test(line)) {
      pendingVolume = line;
      carried = [];
      current = null;
      continue;
    }
    if (short && CHAPTER_RE.test(line)) {
      current = { title: line, paragraphs: carried };
      if (pendingVolume) current.volume = pendingVolume;
      pendingVolume = undefined;
      carried = [];
      chapters.push(current);
      continue;
    }
    if (current) current.paragraphs.push(line);
    else if (pendingVolume !== undefined) carried.push(line);
    else preface.push(line);
  }

  // 最後一個卷名後面沒有任何章：文字接到上一章末尾
  if (pendingVolume !== undefined && carried.length && chapters.length) {
    chapters[chapters.length - 1].paragraphs.push(pendingVolume, ...carried);
  }

  if (chapters.length === 0) {
    return [{ title: bookTitle, paragraphs: preface }];
  }

  const prefaceChars = preface.reduce((n, l) => n + l.length, 0);
  if (prefaceChars >= MIN_PREFACE_CHARS) {
    chapters.unshift({ title: '前言', paragraphs: preface });
  }
  return chapters;
}

export function titleFromFileName(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim() || name;
}
