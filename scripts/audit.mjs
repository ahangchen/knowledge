#!/usr/bin/env node
// 无头浏览器自动审计：SVG 文字出框 / 节点文字重叠 / 绿色与橙色色系之外的高饱和颜色（首页知识图谱的叶子允许红色）/ JS 报错。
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
    // 知识图谱等字体加载后的自动适配动画结束
    if (await page.locator('.graph').count()) await page.waitForTimeout(1500);
    const r = await page.evaluate(() => {
      const out = { overflow: [], overlap: [], blue: [] }; // blue 字段名沿用，含义是「色系之外的颜色」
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
      // 3. 配色：站点只用绿色系与橙色系。高饱和度且色相不在这两段内的颜色都报出来
      //    橙色 14–34°（树干 / 树枝的褐色也在这一段），绿色 55–175°（含橄榄色高亮 rikancha）；纸色 / 灰色等低饱和中性色不限制
      //    例外：首页知识图谱（.graph 内）的叶子按用户要求有绿 / 橙 / 红三色，红色 345–8° 只在那里放行
      const hueOf = (r, g, b) => {
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
        if (!d) return null;
        return { h: (((mx === r ? (g - b) / d : mx === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360), sat: d / mx };
      };
      const offPalette = (r, g, b, allowRed = false) => {
        const c = hueOf(r, g, b);
        if (!c || c.sat < 0.3) return false;
        if (allowRed && (c.h >= 345 || c.h <= 8)) return false;
        return !((c.h >= 14 && c.h <= 34) || (c.h >= 55 && c.h <= 175));
      };
      const seen = new Set();
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'outlineColor', 'fill', 'stroke', 'textDecorationColor']) {
          const v = cs[prop];
          const m = v.match(/rgba?\(([^)]+)\)/);
          if (!m) continue;
          const [r, g, b] = m[1].split(/[ ,/]+/).map(Number);
          if (offPalette(r, g, b, !!el.closest('.graph'))) {
            const key = `${prop}:${v}`;
            if (!seen.has(key)) {
              seen.add(key);
              out.blue.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${key}`);
            }
          }
        }
      }
      // 3b. 叠在画布上的控件（图例 / 工具栏 / 标题区）不能压住节点和节点文字
      const overlays = [...document.querySelectorAll('.graph__legend, .graph__tools, .graph__hero')].map((el) => ({ el, r: el.getBoundingClientRect() }));
      if (overlays.length) {
        const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        const items = [...document.querySelectorAll('.graph__node, .graph__label')];
        for (const it of items) {
          const ir = it.getBoundingClientRect();
          if (!ir.width) continue;
          for (const o of overlays)
            if (hit(ir, o.r)) {
              const box = (r) => `[${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}]`;
              out.overlap.push(`节点「${it.textContent?.slice(0, 12) || 'circle'}」${box(ir)} 被 ${o.el.className} ${box(o.r)} 遮挡`);
              break;
            }
        }
      }
      // 4. Canvas（交互演示）：统计色系外的像素占比
      for (const [i, c] of [...document.querySelectorAll('canvas')].entries()) {
        const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
        if (!d) continue;
        let off = 0, n = 0;
        for (let k = 0; k < d.length; k += 4 * 97) {
          if (d[k + 3] < 128) continue;
          n++;
          if (offPalette(d[k], d[k + 1], d[k + 2])) off++;
        }
        if (n && off / n > 0.01) out.blue.push(`canvas#${i} 约 ${((off / n) * 100).toFixed(1)}% 像素在绿色 / 橙色色系之外`);
      }
      return out;
    });
    const n = r.overflow.length + r.overlap.length + r.blue.length + errors.length;
    total += n;
    console.log(`\n${p}  ${n ? `✗ ${n} 个问题` : '✓ 通过'}`);
    for (const x of r.overflow) console.log(`  出框: ${x}`);
    for (const x of [...new Set(r.overlap)]) console.log(`  文字重叠: ${x}`);
    for (const x of r.blue) console.log(`  色系外颜色: ${x}`);
    for (const x of errors) console.log(`  JS 错误: ${x}`);
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(total ? `\n合计 ${total} 个问题` : '\n全部通过');
process.exit(total ? 1 : 0);
