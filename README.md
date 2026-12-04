# 小說閱讀器

自己用的 iPhone 小說閱讀器（PWA）。匯入 txt 閱讀，書和進度只存在手機上。用詞見 [GLOSSARY.md](GLOSSARY.md)。

## 開發

```
npm install
npm run dev      # 開發伺服器
npm test         # 分章、編碼測試
npm run build    # 產生 dist/
```

## 代抓伺服器（Cloudflare Worker）

網路書透過 `worker/` 裡的 Worker 代抓小說狂人（czbooks.net）的頁面。它只代抓 czbooks 的書籍頁與章節頁，也只接受閱讀器網址發出的請求。

```
cd worker
npm install
npx wrangler login   # 第一次：瀏覽器登入 Cloudflare 並授權
npx wrangler deploy
```

部署後的網址寫在 `src/config.ts` 的 `PROXY_URL`。本機開發時 `npx wrangler dev --port 8787` 會在本機跑一份。

## 部署到 GitHub Pages

1. 在 GitHub 建一個 repo（例如 `novel-reader`），把這個資料夾推上去（分支 `main`）。
2. repo 的 **Settings → Pages → Build and deployment → Source** 選 **GitHub Actions**。
3. 之後每次推到 `main`，`.github/workflows/deploy.yml` 會自動測試、打包、部署。
   網址是 `https://<你的帳號>.github.io/novel-reader/`。

## 在 iPhone 上安裝

1. 用 **Safari** 打開上面的網址。
2. 點分享按鈕 →「**加入主畫面**」。
3. 之後從主畫面的圖示打開。請一律從圖示打開：直接在 Safari 裡用的話，iOS 可能在一段時間沒用後清掉資料。

刪掉主畫面圖示會連同書和進度一起刪除，記得偶爾到書架右上角「備份」匯出一份。
