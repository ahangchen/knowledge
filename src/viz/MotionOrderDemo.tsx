import { useEffect, useRef, useState } from 'react';

/**
 * 高阶运动建模演示（对应 SLARM 的 Taylor 展开运动函数）。
 * 一辆车在路口先减速再加速，真实轨迹是 x(Δt) = vΔt + aΔt²/2 + jΔt³/6。
 * 拖动 Δt，对比只看当前帧的三个模型（匀速 / 到二阶 / 到三阶）把车外推到哪里。
 */

const W = 680;
const H = 350;
const X0 = 80; // 位移 0 的车头位置（下方车道）
const X1 = 640; // 位移 1.0 的车头位置（下方车道）

// 真实运动系数：速度 v、加速度 a、加加速度 j（归一化单位）
const V = 1.0;
const A = -2.4;
const J = 3.6;

function truth(dt: number): number {
  return V * dt + (A * dt * dt) / 2 + (J * dt * dt * dt) / 6;
}
function predict(dt: number, order: 1 | 2 | 3): number {
  let x = V * dt;
  if (order >= 2) x += (A * dt * dt) / 2;
  if (order >= 3) x += (J * dt * dt * dt) / 6;
  return x;
}

const GREEN = '#1B813E'; // 常磐
const AMBER = '#CA7A2C'; // 琥珀
const ORANGE = '#FB9966'; // 深支子
const INK = '#1C1C1C';
const GREY = '#8C8578';

const px = (x: number) => X0 + (X1 - X0) * x;

function road(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  ctx.fillStyle = '#EFEBE3';
  ctx.fillRect(x, y - 22, w, 44);
  ctx.strokeStyle = '#C9C2B4';
  ctx.lineWidth = 1;
  for (let d = x + 6; d < x + w - 12; d += 26) {
    ctx.beginPath();
    ctx.moveTo(d, y);
    ctx.lineTo(d + 12, y);
    ctx.stroke();
  }
}

function car(ctx: CanvasRenderingContext2D, x: number, y: number, fill: string, stroke: string, outline: boolean) {
  // 车头在 x，车道中线在 y；车身 46×18，车顶 24×10
  ctx.lineWidth = 2;
  ctx.strokeStyle = stroke;
  ctx.fillStyle = outline ? 'rgba(255,251,251,0.92)' : fill;
  ctx.beginPath();
  ctx.roundRect(x - 46, y - 9, 46, 18, 5);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(x - 38, y - 17, 24, 10, 3);
  ctx.fill();
  ctx.stroke();
  for (const wx of [x - 36, x - 10]) {
    ctx.beginPath();
    ctx.arc(wx, y + 10, 4, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
  }
}

export default function MotionOrderDemo() {
  const [dt, setDt] = useState(0.8);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trueX = truth(dt);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);

    // ---------- 上方：真实轨迹的 6 帧快照（每帧一格，车在各自格里） ----------
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = INK;
    ctx.fillText('真实轨迹：同一辆车在 6 个时刻的快照（虚线是当前帧的车头位置）', 20, 20);
    const cellW = 100;
    const gap = 12;
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const cx = 20 + i * (cellW + gap);
      const cy = 62;
      const cur = Math.abs(t - dt) < 1e-6;
      if (cur) {
        ctx.fillStyle = 'rgba(251,153,102,0.16)';
        ctx.beginPath();
        ctx.roundRect(cx - 6, cy - 34, cellW + 12, 68, 8);
        ctx.fill();
        ctx.strokeStyle = ORANGE;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      road(ctx, cx, cy, cellW);
      // 起点参考线：每格内 x = 12
      ctx.strokeStyle = GREY;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx + 12, cy - 20);
      ctx.lineTo(cx + 12, cy + 20);
      ctx.stroke();
      ctx.setLineDash([]);
      // 位移 0..0.45 映射到格内 12..92
      const hx = cx + 12 + (truth(t) / 0.45) * 80;
      car(ctx, hx, cy, cur ? INK : '#D9D2C4', cur ? INK : '#BDB5A6', false);
      ctx.fillStyle = cur ? '#A36336' : '#6F6A60';
      ctx.font = cur ? '700 12px system-ui, sans-serif' : '600 11px system-ui, sans-serif';
      ctx.fillText(`Δt = ${t.toFixed(1)}`, cx + 24, cy + 38);
    }

    // ---------- 下方：当前 Δt 下，真实位置与三个模型的外推位置 ----------
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = INK;
    ctx.fillText(`当前帧 Δt = ${dt.toFixed(1)}：真实车在哪，三个模型把车外推到哪`, 20, 142);
    const ry = 190;
    road(ctx, 20, ry, W - 40);
    ctx.strokeStyle = GREY;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(px(0), ry - 20);
    ctx.lineTo(px(0), ry + 20);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#6F6A60';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText('当前帧车头', px(0) - 24, ry + 36);
    // 位移刻度
    for (const x of [0.25, 0.5, 0.75, 1.0]) {
      ctx.fillStyle = '#6F6A60';
      ctx.fillText(x.toFixed(2), px(x) - 12, ry + 36);
    }
    // 真实位置
    car(ctx, px(trueX), ry, INK, INK, false);
    ctx.fillStyle = '#A36336';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText('真实', Math.max(20, px(trueX) - 40), ry - 28);

    // 三个模型：竖向虚线落到车道下方，方框里写阶数和外推位移
    const rows: [1 | 2 | 3, number, string, string][] = [
      [1, ry + 70, GREEN, '1 阶 匀速'],
      [2, ry + 94, AMBER, '2 阶 +加速度'],
      [3, ry + 118, ORANGE, '3 阶 +加加速度'],
    ];
    ctx.font = '600 11px system-ui, sans-serif';
    for (const [order, y, color, label] of rows) {
      const x = px(Math.min(predict(dt, order), 1.12));
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x, ry + 24);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.setLineDash([]);
      const text = `${label} → ${predict(dt, order).toFixed(3)}`;
      const bw = Math.ceil(ctx.measureText(text).width) + 24;
      const bx = Math.max(20, Math.min(W - 20 - bw, x - bw / 2));
      ctx.fillStyle = 'rgba(255,251,251,0.95)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, y - 11, bw, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillText(text, bx + 12, y + 4);
    }
  }, [dt, trueX]);

  const e1 = Math.abs(predict(dt, 1) - trueX);
  const e2 = Math.abs(predict(dt, 2) - trueX);
  const e3 = Math.abs(predict(dt, 3) - trueX);

  return (
    <figure className="viz">
      <div className="viz__title">交互演示：匀速假设、二阶、三阶外推差多少</div>
      <div className="viz__controls">
        <label>
          要渲染的时刻 Δt = <b style={{ color: 'var(--primary)', fontVariantNumeric: 'tabular-nums' }}>{dt.toFixed(2)}</b>
          <input type="range" min={0} max={1} step={0.05} value={dt} onChange={(e) => setDt(+e.target.value)} />
        </label>
      </div>
      <div className="viz__stats">
        <span className="viz__stat">
          1 阶误差<b style={{ color: GREEN }}>{e1.toFixed(3)}</b>
        </span>
        <span className="viz__stat">
          2 阶误差<b style={{ color: AMBER }}>{e2.toFixed(3)}</b>
        </span>
        <span className="viz__stat">
          3 阶误差<b style={{ color: '#A36336' }}>{e3.toFixed(3)}</b>
        </span>
      </div>
      <canvas ref={canvasRef} width={W} height={H} style={{ maxWidth: '100%', height: 'auto' }} />
      <p className="viz__caption">
        上面一行是同一辆车在路口先减速再加速的 6 帧快照，橙色框是当前选中的 Δt。下面的车道只看当前帧：深色车是 Δt 时刻的真实位置，三个彩色方框是三个模型的外推位置，
        绿色只带速度项（STORM 的匀速假设），琥珀色带到加速度项，橙色带到加加速度项（SLARM 取 L = 3）。Δt 越大，低阶外推偏得越远；这辆车本身就是三阶多项式，所以三阶模型误差为零。
        真实行人四肢的运动比这更高阶，论文的消融显示三阶之后收益趋近于零。
      </p>
    </figure>
  );
}
