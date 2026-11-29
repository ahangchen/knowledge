import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * 四叉树纹理自适应切分演示（对应 CompactSplat 的 Texture-Aware Partitioner）。
 * 合成一张"墙面 + 百叶窗 + 门 + 盆栽 + 地板"的灰度室内示意图，拖动阈值 τ 看块怎么分裂与合并。
 */

const N = 192; // 图像边长
const S_MAX = 16; // 最大块
const K = 2; // 画布放大倍数

// 确定性伪随机
function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return ((h >>> 0) % 10000) / 10000;
}

// 场景区域（像素坐标），底图上色和文字标注共用
const REGIONS = {
  wall: { x0: 0, y0: 0, x1: N, y1: 166 },
  blinds: { x0: 14, y0: 10, x1: 62, y1: 54 },
  door: { x0: 90, y0: 60, x1: 122, y1: 166 },
  plant: { cx: 150, cy: 128, r: 30 },
  floor: { x0: 0, y0: 166, x1: N, y1: N },
};

function intensity(x: number, y: number): number {
  // 墙面：缓慢渐变，Δ 很小
  let v = 0.62 + 0.04 * (x / N);
  // 百叶窗：高频条纹
  const b = REGIONS.blinds;
  if (x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1) v = (y - b.y0) % 8 < 4 ? 0.16 : 0.92;
  // 门：两条深色门框 + 平坦门板
  const d = REGIONS.door;
  if (x >= d.x0 && x < d.x1 && y >= d.y0) {
    v = 0.78;
    if (x < d.x0 + 3 || x >= d.x1 - 3) v = 0.12;
    if (x > d.x0 + 26 && x < d.x0 + 30 && y > d.y0 + 44 && y < d.y0 + 52) v = 0.3; // 门把手
  }
  // 盆栽：随机噪声纹理
  const p = REGIONS.plant;
  const dx = x - p.cx;
  const dy = y - p.cy;
  if (dx * dx + dy * dy < p.r * p.r) v = 0.22 + 0.5 * hash(x, y);
  // 花盆：深色梯形
  if (y >= p.cy + p.r - 6 && y < p.cy + p.r + 16 && x > p.cx - 12 - (y - p.cy - p.r + 6) * 0.5 && x < p.cx + 12 + (y - p.cy - p.r + 6) * 0.5) v = 0.3;
  // 地板：木地板条纹
  if (y >= REGIONS.floor.y0) v = 0.46 + 0.04 * ((x + y) / N) + (x % 24 < 1 ? -0.12 : 0);
  return v;
}

const INTENSITY = new Float32Array(N * N);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) INTENSITY[y * N + x] = intensity(x, y);

interface Leaf {
  x: number;
  y: number;
  s: number;
  depth: number;
  delta: number;
}

function partition(tau: number): Leaf[] {
  const leaves: Leaf[] = [];
  const recurse = (x: number, y: number, s: number, depth: number) => {
    let min = Infinity;
    let max = -Infinity;
    for (let yy = y; yy < y + s; yy++) {
      for (let xx = x; xx < x + s; xx++) {
        const v = INTENSITY[yy * N + xx];
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    const delta = max - min;
    if (delta > tau && s > 1) {
      const h = s / 2;
      recurse(x, y, h, depth + 1);
      recurse(x + h, y, h, depth + 1);
      recurse(x, y + h, h, depth + 1);
      recurse(x + h, y + h, h, depth + 1);
    } else {
      leaves.push({ x, y, s, depth, delta });
    }
  };
  for (let y = 0; y < N; y += S_MAX) for (let x = 0; x < N; x += S_MAX) recurse(x, y, S_MAX, 0);
  return leaves;
}

const ACCENT = '#616138'; // 璃寛茶

export default function QuadtreeDemo() {
  const [tau, setTau] = useState(0.12);
  const [footprint, setFootprint] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const leaves = useMemo(() => partition(tau), [tau]);
  const gpp = leaves.length / (N * N);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    // 1. 底图：不透明、满对比度
    const img = ctx.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      const v = INTENSITY[i];
      img.data[i * 4] = Math.round(34 + (250 - 34) * v);
      img.data[i * 4 + 1] = Math.round(30 + (246 - 30) * v);
      img.data[i * 4 + 2] = Math.round(26 + (238 - 26) * v);
      img.data[i * 4 + 3] = 255;
    }
    const off = document.createElement('canvas');
    off.width = N;
    off.height = N;
    off.getContext('2d')!.putImageData(img, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(off, 0, 0, c.width, c.height);

    // 2. 只给"被合并"的大块（≥4×4）加一层很淡的绿色底，小方块完全不盖
    for (const l of leaves) {
      if (l.s >= 4) {
        ctx.fillStyle = `rgba(27,129,62,${0.035 + 0.03 * (4 - l.depth)})`;
        ctx.fillRect(l.x * K, l.y * K, l.s * K, l.s * K);
      }
    }
    // 3. 块边界：常磐绿细线
    // 小块（高频区域）边线更淡：密集的细线会把底图纹理盖成一片绿
    ctx.lineWidth = 1;
    for (const [minS, a] of [
      [8, 0.8],
      [4, 0.5],
      [0, 0.22],
    ] as [number, number][]) {
      ctx.strokeStyle = `rgba(27,129,62,${a})`;
      for (const l of leaves) {
        if (l.s >= minS && (minS === 0 || l.s < minS * 2)) ctx.strokeRect(l.x * K + 0.5, l.y * K + 0.5, l.s * K - 1, l.s * K - 1);
      }
    }

    // 4. 高斯足迹：只画轮廓，不填充，避免把底图糊掉
    if (footprint) {
      ctx.strokeStyle = 'rgba(251,153,102,0.8)';
      ctx.lineWidth = 1.4;
      for (const l of leaves) {
        if (l.s < 4) continue;
        const cx = (l.x + l.s / 2) * K;
        const cy = (l.y + l.s / 2) * K;
        const r = l.s * K * 0.42;
        ctx.beginPath();
        ctx.ellipse(cx, cy, r, r, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 5. 区域标注
    const tag = (text: string, x: number, y: number, dark: boolean) => {
      ctx.font = '600 11px system-ui, sans-serif';
      const w = ctx.measureText(text).width + 10;
      ctx.fillStyle = dark ? 'rgba(28,28,28,0.78)' : 'rgba(255,251,251,0.86)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, 17, 4);
      ctx.fill();
      ctx.fillStyle = dark ? '#FFFFFB' : ACCENT;
      ctx.fillText(text, x + 5, y + 12.5);
    };
    tag('墙面', 6 * K, 70 * K, false);
    tag('百叶窗', 16 * K, 40 * K, false);
    tag('门', 96 * K, 66 * K, false);
    tag('盆栽', 134 * K, 92 * K, false);
    tag('地板', 6 * K, 170 * K, false);
  }, [leaves, footprint]);

  const depthCount = useMemo(() => {
    const arr = [0, 0, 0, 0, 0];
    for (const l of leaves) arr[Math.min(4, l.depth)] += 1;
    return arr;
  }, [leaves]);

  return (
    <figure className="viz">
      <div className="viz__title">交互演示：阈值 τ 如何决定高斯的数量</div>
      <div className="viz__controls">
        <label>
          阈值 τ = <b style={{ color: 'var(--primary)', fontVariantNumeric: 'tabular-nums' }}>{tau.toFixed(3)}</b>
          <input type="range" min={0} max={0.5} step={0.005} value={tau} onChange={(e) => setTau(+e.target.value)} />
        </label>
        <label>
          <input type="checkbox" checked={footprint} onChange={(e) => setFootprint(e.target.checked)} />
          显示每个块对应的高斯足迹
        </label>
      </div>
      <div className="viz__stats">
        <span className="viz__stat">
          块数（= 高斯数）<b>{leaves.length}</b>
        </span>
        <span className="viz__stat">
          GPP<b>{gpp.toFixed(3)}</b>
        </span>
        <span className="viz__stat">
          相比逐像素节省<b>{Math.round((1 - gpp) * 100)}%</b>
        </span>
        <span className="viz__stat">
          16×16 / 8×8 / 4×4 / 2×2 / 1×1
          <b>{depthCount.join(' / ')}</b>
        </span>
      </div>
      <canvas ref={canvasRef} width={N * K} height={N * K} />
      <p className="viz__caption">
        底图是一张合成的室内灰度示意图：墙面和地板亮度几乎不变，百叶窗和盆栽是高频纹理，门框是细长的深色边缘。
        绿色细线是四叉树的叶子块，每块对应一个高斯基元；极淡的绿色底表示被合并成的大块（4×4 及以上），没有被着色的小块保持逐像素。
        勾选"高斯足迹"后，橙色圆圈画出大块（4×4 及以上）对应的高斯轮廓，块越大圆越大（s<sub>k</sub> = Δs<sub>k</sub> ⊙ b<sub>k</sub>）。
        把 τ 拉到 0 时所有块都分裂到像素级，相当于逐像素预测；τ 越大，墙面和地板越早停止分裂，块数快速下降，而百叶窗和盆栽始终被切到最细。
      </p>
    </figure>
  );
}
