export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

let toastTimer = 0;
export function toast(msg: string, ms = 2600): void {
  document.querySelector('.toast')?.remove();
  const t = el('div', 'toast');
  t.textContent = msg;
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.remove(), ms);
}

/** 打開一個面板；點背景關閉。回傳 sheet 元素與 close 函式。 */
export function openSheet(full = false): { sheet: HTMLElement; close: () => void } {
  const overlay = el('div', 'overlay');
  const sheet = el('div', full ? 'sheet full' : 'sheet');
  overlay.append(sheet);
  const close = () => overlay.remove();
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  document.body.append(overlay);
  return { sheet, close };
}

/** 讓使用者選檔案（會開啟 iPhone 的「檔案」App） */
export function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = el('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';
    input.addEventListener('change', () => {
      resolve(Array.from(input.files ?? []));
      input.remove();
    });
    document.body.append(input);
    input.click();
  });
}
