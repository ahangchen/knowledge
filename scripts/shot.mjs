#!/usr/bin/env node
// 无头浏览器截图，用于交付前的视觉自检。
// 用法：node scripts/shot.mjs <URL或路径> <输出.png> [--width 1280] [--height 900] [--full] [--selector ".viz:nth-of-type(2)"] [--wait 1500] [--scroll-to "text=交互演示"]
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
  const sel = opt('--selector');
  if (sel) {
    const loc = page.locator(sel).first();
    await loc.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await loc.screenshot({ path: out });
  } else {
    await page.screenshot({ path: out, fullPage: has('--full') });
  }
  console.log(`saved ${out}${errors.length ? `\nerrors:\n  ${errors.join('\n  ')}` : ''}`);
} finally {
  await browser.close();
}
