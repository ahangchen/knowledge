#!/usr/bin/env node
// 无头浏览器截图，用于交付前的视觉自检。
// 用法：node scripts/shot.mjs <URL或路径> <输出.png> [--width 1280] [--height 900] [--full] [--each-viz /tmp/prefix] [--selector ".viz"] [--wait 1500]
// 首次使用需装浏览器（国内用镜像）：
//   PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright pnpm exec playwright install chromium-headless-shell
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const has = (k) => args.includes(k);
const url = args[0]?.startsWith('http') ? args[0] : `http://localhost:5173${args[0] ?? '/'}`;
const out = args[1] ?? '/tmp/shot.png';

const browser = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: +opt('--width', 1280), height: +opt('--height', 900) }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.goto(url, { wait: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(+opt('--wait', 1800));
  if (opt('--scroll-to')) {
    await page.locator(opt('--scroll-to')).first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
  }
  // --full：页面若是内部容器滚动（body 不变高），把视口拉到内容高度再截
  if (has('--full')) {
    const h = await page.evaluate(() => {
      let m = document.documentElement.scrollHeight;
      for (const el of document.querySelectorAll('body *')) {
        const o = getComputedStyle(el).overflowY;
        if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) m = Math.max(m, el.scrollHeight);
      }
      return m;
    });
    await page.setViewportSize({ width: +opt('--width', 1280), height: Math.min(Math.max(h + 24, 900), 12000) });
    await page.waitForTimeout(500);
  }
  const sel = opt('--selector');
  if (sel) {
    const loc = page.locator(sel).first();
    await loc.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await loc.screenshot({ path: out });
  } else if (opt('--each-viz')) {
    // --each-viz <前缀>：页面里每个 figure.viz 单独截一张，文件名 <前缀>_<序号>.png
    const vizs = page.locator('figure.viz');
    const n = await vizs.count();
    for (let i = 0; i < n; i++) {
      const f = vizs.nth(i);
      await f.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await f.screenshot({ path: `${opt('--each-viz')}_${i}.png` });
      console.log(`saved ${opt('--each-viz')}_${i}.png`);
    }
  } else {
    await page.screenshot({ path: out });
  }
  console.log(`saved ${out}${errors.length ? `\nerrors:\n  ${errors.join('\n  ')}` : ''}`);
} finally {
  await browser.close();
}
