# 部署 Trace

运行 `npm run dev` 或 `npm run preview`，访问 [游乐场](http://127.0.0.1:4173/play/)。无需安装依赖。
上传前用 `node tools/export.mjs` 将站点原文件复制到 `dist/`，再用 `node tools/check-site.mjs` 核对站内链接。
- [Cloudflare Pages 拖拽](https://developers.cloudflare.com/pages/get-started/direct-upload/) 在 Workers & Pages 中选择 Direct Upload，拖入 `dist/` 后发布。
- Cloudflare CLI 登录后，首次用 `npx wrangler pages project create trace` 创建项目，之后用 `npx wrangler pages deploy dist --project-name trace` 发布。
- [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) 在 Settings → Pages 选择 GitHub Actions，首次可手动运行 Publish GitHub Pages，以后推送 `main` 自动发布。
- [StackBlitz 一键打开仓库](https://stackblitz.com/github/SLOE-debug/trace?startScript=dev) 会执行 `npm run dev`，在预览中点击“游乐场”。
