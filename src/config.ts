// 代抓伺服器（Cloudflare Worker）的網址。開發時用本機的 wrangler dev。
export const PROXY_URL = import.meta.env.DEV
  ? 'http://localhost:8787'
  : 'https://novel-reader-proxy.novel-reader-proxy.workers.dev';
