#!/usr/bin/env node
// 无头浏览器自动审计：SVG 文字出框 / 节点文字重叠 / 蓝色系颜色 / JS 报错。
// 用法：node scripts/audit.mjs <路径...>   例：node scripts/audit.mjs / /a/compactsplat-2026 /c/slam
import { chromium } from 'playwright';

const paths = process.argv.slice(2);
if (!paths.length) paths.push('/');
const browser = await chromium.launch({ args: ['--no-sandbox'] });
let total = 0;
try {
  for (const p of paths) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://localhost:5173${p}`, { wait: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(2500);
    const r = await page.evaluate(() => {
      const out = { overflow: [], overlap: [], blue: [] };
      // 1. flow 图文字出框：同一 <g> 内 text 的包围盒必须在 rect 内
      for (const g of document.querySelectorAll('svg g')) {
        const rect = g.querySelector(':scope > rect');
        if (!rect || !rect.getAttribute('rx')) continue; // 只检查带圆角的节点框（flow），柱状图的数值标签在柱子上方
        const texts = [...g.querySelectorAll(':scope > text')];
        if (!texts.length) continue;
        const rb = rect.getBBox();
        for (const t of texts) {
          const tb = t.getBBox();
          // 数值标签位于柱子上方（文字中心不在框内），不算节点文字
          if (tb.y + tb.height / 2 < rb.y || tb.y + tb.height / 2 > rb.y + rb.height) continue;
          if (tb.x < rb.x + 2 || tb.x + tb.width > rb.x + rb.width - 2 || tb.y < rb.y + 1 || tb.y + tb.height > rb.y + rb.height - 1) {
            out.overflow.push(`${t.textContent} (text ${Math.round(tb.width)}×${Math.round(tb.height)} in box ${Math.round(rb.width)}×${Math.round(rb.height)})`);
          }
        }
      }
      // 2. SVG 文字互相重叠（知识图谱节点标签等）
      for (const svg of document.querySelectorAll('svg')) {
        const ts = [...svg.querySelectorAll('text')].filter((t) => (t.textContent ?? '').trim());
        const bs = ts.map((t) => ({ t, b: t.getBBox(), r: t.getBoundingClientRect() }));
        for (let i = 0; i < bs.length; i++)
          for (let j = i + 1; j < bs.length; j++) {
            const a = bs[i].r, c = bs[j].r;
            const w = Math.min(a.right, c.right) - Math.max(a.left, c.left);
            const h = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
            if (w > 2 && h > 2) out.overlap.push(`"${bs[i].t.textContent}" × "${bs[j].t.textContent}"`);
          }
      }
      // 3. 蓝色系：色相 185–300 且饱和度够高
      const parse = (s) => {
        const m = s.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const [r, g, b] = m[1].split(/[ ,/]+/).map(Number);
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
        if (!d) return null;
        let h = ((mx === r ? (g - b) / d : mx === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360;
        const sat = d / mx;
        return { h, sat, s };
      };
      const seen = new Set();
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'fill', 'stroke']) {
          const v = cs[prop];
          const c = parse(v);
          if (c && c.h >= 185 && c.h <= 300 && c.sat >= 0.25) {
            const key = `${prop}:${v}`;
            if (!seen.has(key)) {
              seen.add(key);
              out.blue.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${key}`);
            }
          }
        }
      }
      return out;
    });
    const n = r.overflow.length + r.overlap.length + r.blue.length + errors.length;
    total += n;
    console.log(`\n${p}  ${n ? `✗ ${n} 个问题` : '✓ 通过'}`);
    for (const x of r.overflow) console.log(`  出框: ${x}`);
    for (const x of [...new Set(r.overlap)]) console.log(`  文字重叠: ${x}`);
    for (const x of r.blue) console.log(`  蓝色系: ${x}`);
    for (const x of errors) console.log(`  JS 错误: ${x}`);
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(total ? `\n合计 ${total} 个问题` : '\n全部通过');
process.exit(total ? 1 : 0);
