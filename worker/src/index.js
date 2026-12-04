// 小說閱讀器的代抓伺服器（Cloudflare Worker）。
// 只代抓小說狂人（czbooks.net）的書籍頁與章節頁，也只回應閱讀器自己的網址。

const ALLOWED_ORIGINS = ['https://shih-huai.github.io', 'http://localhost:5178'];
const PATH_RE = /^\/n\/[A-Za-z0-9]+(\/[A-Za-z0-9]+)?\/?$/;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') ?? '';
    if (!ALLOWED_ORIGINS.includes(origin)) return new Response('forbidden origin', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET' } });
    }
    if (request.method !== 'GET') return new Response('method not allowed', { status: 405, headers: cors });

    let target;
    try {
      target = new URL(new URL(request.url).searchParams.get('url') ?? '');
    } catch {
      return new Response('bad url', { status: 400, headers: cors });
    }
    if (target.protocol !== 'https:' || target.hostname !== 'czbooks.net' || !PATH_RE.test(target.pathname)) {
      return new Response('only czbooks.net book and chapter pages', { status: 403, headers: cors });
    }
    target.hash = '';
    target.search = '';

    const res = await fetch(target, {
      headers: { 'User-Agent': UA, Accept: 'text/html', 'Accept-Language': 'zh-TW,zh;q=0.9' },
    });
    return new Response(res.body, {
      status: res.status,
      headers: { ...cors, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  },
};
