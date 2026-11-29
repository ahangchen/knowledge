import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * 四叉树纹理自适应切分演示（对应 CompactSplat 的 Texture-Aware Partitioner）。
 * 合成一张"墙面 + 百叶窗 + 盆栽 + 门框"的灰度图，拖动阈值 τ 看块怎么分裂与合并。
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

function intensity(x: number, y: number): number {
  // 墙面：缓慢渐变，Δ 很小
  let v = 0.56 + 0.05 * (x / N);
  // 百叶窗：高频条纹
  if (x >= 14 && x < 62 && y >= 10 && y < 54) v = (y % 8) < 4 ? 0.18 : 0.9;
  // 门框：两条细边 + 平坦门板
  if (x >= 90 && x < 122 && y >= 60) {
    v = 0.74;
    if (x < 93 || x >= 119) v = 0.12;
  }
  // 盆栽：随机噪声纹理
  const dx = x - 150;
  const dy = y - 128;
  if (dx * dx + dy * dy < 30 * 30) v = 0.3 + 0.55 * hash(x, y);
  // 地板：轻微斜向渐变
  if (y >= 166) v = 0.4 + 0.03 * ((x + y) / N);
  return v;
}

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
        const v = intensity(xx, yy);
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

function sepia(v: number): string {
  // 把灰度映射成符合站点主题的暖色：深色偏璃寛茶，浅色偏胡粉
  const r = Math.round(97 + (255 - 97) * v);
  const g = Math.round(97 + (251 - 97) * v);
  const b = Math.round(56 + (251 - 56) * v);
  return `rgb(${r},${g},${b})`;
}

export default function QuadtreeDemo() {
  const [tau, setTau] = useState(0.06);
  const [footprint, setFootprint] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const leaves = useMemo(() => partition(tau), [tau]);
  const gpp = leaves.length / (N * N);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    // 画底图
    const img = ctx.createImageData(N, N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const v = intensity(x, y);
        const i = (y * N + x) * 4;
        img.data[i] = Math.round(97 + (255 - 97) * v);
        img.data[i + 1] = Math.round(97 + (251 - 97) * v);
        img.data[i + 2] = Math.round(56 + (251 - 56) * v);
        img.data[i + 3] = 255;
      }
    }
    const off = document.createElement('canvas');
    off.width = N;
    off.height = N;
    off.getContext('2d')!.putImageData(img, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(off, 0, 0, c.width, c.height);

    // 大块的半透明覆盖：块越大颜色越深
    for (const l of leaves) {
      if (l.s > 1) {
        ctx.fillStyle = `rgba(251,153,102,${0.08 + 0.06 * (4 - l.depth)})`;
        ctx.fillRect(l.x * K, l.y * K, l.s * K, l.s * K);
      }
    }
    // 块边界
    ctx.strokeStyle = 'rgba(97,97,56,0.9)';
    ctx.lineWidth = 1.2;
    for (const l of leaves) {
      ctx.strokeRect(l.x * K + 0.5, l.y * K + 0.5, l.s * K - 1, l.s * K - 1);
    }
    // 高斯足迹：每个叶子块一个椭圆，尺度随块尺寸放大
    if (footprint) {
      ctx.lineWidth = 1.6;
      for (const l of leaves) {
        const cx = (l.x + l.s / 2) * K;
        const cy = (l.y + l.s / 2) * K;
        const r = Math.max(3, l.s * K * 0.55);
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, 'rgba(251,153,102,0.55)');
        g.addColorStop(0.6, 'rgba(251,153,102,0.18)');
        g.addColorStop(1, 'rgba(251,153,102,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, r, r, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    void sepia;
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
        底图是一张合成的室内灰度图：墙面和地板几乎平坦，百叶窗和盆栽是高频纹理，门框是细长的几何边缘。
        橙色圆斑表示"一个叶子块对应一个高斯基元"，块越大高斯被放大得越多（s<sub>k</sub> = Δs<sub>k</sub> ⊙ b<sub>k</sub>）。
        把 τ 拉到 0 时所有块都分裂到像素级，相当于逐像素预测；τ 越大，平坦区域越早停止分裂。
      </p>
    </figure>
  );
}
