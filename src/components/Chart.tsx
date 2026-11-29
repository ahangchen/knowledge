/**
 * 轻量图表组件：在 Markdown 里用 ```chart 代码块（JSON）声明，渲染为带坐标轴的 SVG。
 *
 * type: line | bars | scatter | flow
 * 详见 src/lib/chart-spec.md
 */
import { useMemo } from 'react';
import { NIPPON, resolveColor, alpha } from '../lib/nippon';

export interface SeriesSpec {
  name?: string;
  points?: [number | string, number][];
  color?: string;
  dashed?: boolean;
  smooth?: boolean;
  labels?: boolean;
}

export interface MarkSpec {
  type: 'vline' | 'hline' | 'point' | 'text' | 'rect';
  x?: number | string;
  y?: number;
  x2?: number | string;
  y2?: number;
  label?: string;
  color?: string;
  dy?: number;
}

export interface ChartSpec {
  type: 'line' | 'bars' | 'scatter' | 'flow';
  title?: string;
  caption?: string;
  height?: number;
  width?: number;
  x?: { label?: string; domain?: [number, number]; ticks?: number[] };
  y?: { label?: string; domain?: [number, number]; ticks?: number[] };
  series?: SeriesSpec[];
  marks?: MarkSpec[];
  nodes?: { id: string; label: string; sub?: string; color?: string; col?: number }[];
  edges?: [string, string][];
  legend?: boolean;
}

const PALETTE = ['rikancha', 'kokikuchinashi', 'tokiwa', 'yamabuki', 'midori', 'kurenai', 'moegi', 'kohaku', 'yanagizome'];

const M = { top: 34, right: 22, bottom: 46, left: 58 };

function niceTicks(min: number, max: number, count = 5): number[] {
  if (min === max) return [min];
  const span = max - min;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  const start = Math.ceil(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

/** 按显示宽度换行：CJK / 全角字符算 1 个单位，其余算 0.55 个单位。 */
function wrapText(text: string, maxUnits: number): string[] {
  const lines: string[] = [];
  let cur = '';
  let w = 0;
  for (const ch of String(text)) {
    const u = /[\u2e80-\uffff]/.test(ch) ? 1 : 0.55;
    if (w + u > maxUnits && cur) {
      lines.push(cur);
      cur = '';
      w = 0;
    }
    cur += ch;
    w += u;
  }
  if (cur) lines.push(cur);
  return lines;
}

function fmt(v: number): string {
  if (Math.abs(v) >= 1000) return v.toFixed(0);
  if (Math.abs(v) >= 100) return `${v}`;
  if (Math.abs(v) >= 10) return v.toFixed(v % 1 === 0 ? 0 : 1);
  return `${+v.toFixed(2)}`;
}

function catmullRom(pts: [number, number][]): string {
  if (pts.length < 3) return pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`;
  }
  return d;
}

export default function Chart({ spec }: { spec: ChartSpec }) {
  const W = spec.width ?? 680;
  const H = spec.height ?? 320;
  const series = spec.series ?? [];

  const model = useMemo(() => {
    if (spec.type === 'flow') return null;
    const isCat = series.some((s) => (s.points ?? []).some((p) => typeof p[0] === 'string'));
    const cats: string[] = [];
    if (isCat) {
      for (const s of series) for (const p of s.points ?? []) if (!cats.includes(String(p[0]))) cats.push(String(p[0]));
    }
    const xs = series.flatMap((s) => (s.points ?? []).filter((p) => typeof p[0] === 'number').map((p) => p[0] as number));
    const ys = series.flatMap((s) => (s.points ?? []).map((p) => p[1]));
    let x0 = 0;
    let x1 = 1;
    if (!isCat) {
      const pad = xs.length > 1 ? (Math.max(...xs) - Math.min(...xs)) * 0.08 : 1;
      x0 = xs.length ? Math.min(...xs) - pad : 0;
      x1 = xs.length ? Math.max(...xs) + pad : 1;
      if (spec.x?.domain) [x0, x1] = spec.x.domain;
    }
    let y0 = ys.length ? Math.min(...ys) : 0;
    let y1 = ys.length ? Math.max(...ys) : 1;
    if (y0 === y1) {
      y0 -= 1;
      y1 += 1;
    }
    const ypad = (y1 - y0) * 0.08;
    y0 -= ypad;
    y1 += ypad;
    if (spec.y?.domain) [y0, y1] = spec.y.domain;
    const plotW = W - M.left - M.right;
    const plotH = H - M.top - M.bottom;
    const sx = (v: number | string): number => {
      if (isCat) return M.left + (cats.indexOf(String(v)) + 0.5) * (plotW / Math.max(1, cats.length));
      return M.left + ((v as number) - x0) / (x1 - x0) * plotW;
    };
    const sy = (v: number): number => M.top + plotH - ((v - y0) / (y1 - y0)) * plotH;
    return { isCat, cats, x0, x1, y0, y1, plotW, plotH, sx, sy, xticks: spec.x?.ticks ?? niceTicks(x0, x1, 5), yticks: spec.y?.ticks ?? niceTicks(y0, y1, 5) };
  }, [spec, series]);

  const flow = useMemo(() => {
    if (spec.type !== 'flow') return null;
    const nodes = spec.nodes ?? [];
    const edges = spec.edges ?? [];
    const layer = new Map<string, number>();
    for (const n of nodes) layer.set(n.id, n.col ?? 0);
    // 未显式指定列（col）的节点按最长路径分层
    for (let it = 0; it < nodes.length; it++) {
      for (const [s, t] of edges) {
        if (layer.get(t)! < layer.get(s)! + 1) layer.set(t, layer.get(s)! + 1);
      }
    }
    const layers: string[][] = [];
    for (const n of nodes) {
      const l = layer.get(n.id) ?? 0;
      (layers[l] ??= []).push(n.id);
    }
    const byId = new Map(nodes.map((n) => [n.id, n]));
    return { layers, byId, edges };
  }, [spec]);

  if (spec.type === 'flow' && flow) {
    const nCols = Math.max(1, flow.layers.length);
    const gapX = 34;
    const gapY = 18;
    const nodeW = 150;
    // 画布宽度由列数决定，保证每个节点都放得下文字
    const FW = spec.width ?? M.left + M.right + nCols * nodeW + (nCols - 1) * gapX;
    const box = new Map<string, { lines: string[]; sub: string[]; h: number }>();
    for (const n of flow.byId.values()) {
      const lines = wrapText(n.label, 9);
      const sub = n.sub ? wrapText(n.sub, 12) : [];
      const h = 12 + lines.length * 17 + (sub.length ? 6 + sub.length * 14 : 0) + 10;
      box.set(n.id, { lines, sub, h });
    }
    const maxRows = Math.max(1, ...flow.layers.map((l) => l.length));
    const FH = Math.max(spec.height ?? 0, M.top + M.bottom + maxRows * 70 + (maxRows - 1) * gapY);
    const pos = new Map<string, { x: number; y: number }>();
    flow.layers.forEach((col, ci) => {
      const total = col.reduce((acc, id) => acc + box.get(id)!.h, 0) + (col.length - 1) * gapY;
      let y = M.top + Math.max(0, (FH - M.top - M.bottom - total) / 2);
      const x = M.left + ci * (nodeW + gapX);
      col.forEach((id) => {
        pos.set(id, { x, y });
        y += box.get(id)!.h + gapY;
      });
    });
    return (
      <figure className="viz">
        {spec.title && <div className="viz__title">{spec.title}</div>}
        <div className="viz__scroll">
        <svg viewBox={`0 0 ${FW} ${FH}`} role="img">
          <defs>
            <marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={NIPPON.sunezumi} />
            </marker>
          </defs>
          {flow.edges.map(([s, t], i) => {
            const a = pos.get(s);
            const b = pos.get(t);
            if (!a || !b) return null;
            const x1 = a.x + nodeW;
            const y1 = a.y + box.get(s)!.h / 2;
            const x2 = b.x;
            const y2 = b.y + box.get(t)!.h / 2;
            const cx = (x1 + x2) / 2;
            return <path key={i} d={`M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}`} fill="none" stroke={NIPPON.sunezumi} strokeWidth={1.4} markerEnd="url(#flow-arrow)" />;
          })}
          {flow.layers.flatMap((col) =>
            col.map((id) => {
              const n = flow.byId.get(id)!;
              const p = pos.get(id)!;
              const bx = box.get(id)!;
              const tinted = !!n.color;
              const fill = tinted ? alpha(resolveColor(n.color), 0.16) : NIPPON.gofun;
              const stroke = tinted ? resolveColor(n.color) : NIPPON.shironezumi;
              return (
                <g key={id}>
                  <rect x={p.x} y={p.y} width={nodeW} height={bx.h} rx={8} fill={fill} stroke={stroke} strokeWidth={tinted ? 1.6 : 1} />
                  <text x={p.x + nodeW / 2} y={p.y + 12 + 13} textAnchor="middle" fontSize={13} fontWeight={600} fill={NIPPON.sumi}>
                    {bx.lines.map((l, i) => (
                      <tspan key={i} x={p.x + nodeW / 2} dy={i ? 17 : 0}>
                        {l}
                      </tspan>
                    ))}
                  </text>
                  {bx.sub.length > 0 && (
                    <text x={p.x + nodeW / 2} y={p.y + 12 + bx.lines.length * 17 + 6 + 11} textAnchor="middle" fontSize={11} fill={tinted ? NIPPON.aisumicha : NIPPON.sunezumi}>
                      {bx.sub.map((l, i) => (
                        <tspan key={i} x={p.x + nodeW / 2} dy={i ? 14 : 0}>
                          {l}
                        </tspan>
                      ))}
                    </text>
                  )}
                </g>
              );
            }),
          )}
        </svg>
        </div>
        {spec.caption && <p className="viz__caption">{spec.caption}</p>}
      </figure>
    );
  }

  if (!model) return null;
  const { isCat, cats, plotW, plotH, sx, sy, xticks, yticks, y0 } = model;
  const colors = series.map((s, i) => resolveColor(s.color, NIPPON[PALETTE[i % PALETTE.length] as keyof typeof NIPPON]));
  const showLegend = (spec.legend ?? series.length > 1) && series.length > 0;
  const band = plotW / Math.max(1, cats.length);
  const barW = isCat ? Math.min(56, (band * 0.78) / Math.max(1, series.length)) : 12;

  return (
    <figure className="viz">
      {spec.title && <div className="viz__title">{spec.title}</div>}
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        {/* 网格与坐标轴 */}
        {yticks.map((t) => (
          <g key={`y${t}`}>
            <line x1={M.left} x2={W - M.right} y1={sy(t)} y2={sy(t)} stroke={NIPPON.shironezumi} strokeOpacity={0.35} strokeDasharray="2 4" />
            <text x={M.left - 8} y={sy(t) + 4} textAnchor="end" fontSize={11} fill={NIPPON.sunezumi}>
              {fmt(t)}
            </text>
          </g>
        ))}
        {isCat
          ? cats.map((c) => (
              <text key={c} x={sx(c)} y={M.top + plotH + 18} textAnchor="middle" fontSize={11} fill={NIPPON.aisumicha}>
                {c}
              </text>
            ))
          : xticks
              .filter((t) => t >= model.x0 && t <= model.x1)
              .map((t) => (
                <g key={`x${t}`}>
                  <line x1={sx(t)} x2={sx(t)} y1={M.top + plotH} y2={M.top + plotH + 5} stroke={NIPPON.sunezumi} />
                  <text x={sx(t)} y={M.top + plotH + 18} textAnchor="middle" fontSize={11} fill={NIPPON.sunezumi}>
                    {fmt(t)}
                  </text>
                </g>
              ))}
        <line x1={M.left} x2={W - M.right} y1={M.top + plotH} y2={M.top + plotH} stroke={NIPPON.sunezumi} />
        <line x1={M.left} x2={M.left} y1={M.top} y2={M.top + plotH} stroke={NIPPON.sunezumi} />
        {spec.x?.label && (
          <text x={W - M.right} y={H - 6} textAnchor="end" fontSize={11.5} fill={NIPPON.rikancha} fontWeight={600}>
            {spec.x.label}
          </text>
        )}
        {spec.y?.label && (
          <text x={12} y={M.top - 12} fontSize={11.5} fill={NIPPON.rikancha} fontWeight={600}>
            {spec.y.label}
          </text>
        )}
        {/* 标注 */}
        {(spec.marks ?? []).map((m, i) => {
          const color = resolveColor(m.color, NIPPON.rikancha);
          if (m.type === 'rect' && m.x !== undefined && m.x2 !== undefined) {
            return <rect key={i} x={sx(m.x)} y={M.top} width={sx(m.x2) - sx(m.x)} height={plotH} fill={color} opacity={0.08} />;
          }
          if (m.type === 'vline' && m.x !== undefined) {
            return (
              <g key={i}>
                <line x1={sx(m.x)} x2={sx(m.x)} y1={M.top} y2={M.top + plotH} stroke={color} strokeDasharray="4 4" strokeWidth={1.2} />
                {m.label && (
                  <text x={sx(m.x) + 5} y={M.top + 12} fontSize={11} fill={color}>
                    {m.label}
                  </text>
                )}
              </g>
            );
          }
          if (m.type === 'hline' && m.y !== undefined) {
            return (
              <g key={i}>
                <line x1={M.left} x2={W - M.right} y1={sy(m.y)} y2={sy(m.y)} stroke={color} strokeDasharray="4 4" strokeWidth={1.2} />
                {m.label && (
                  <text x={W - M.right} y={sy(m.y) - 5} textAnchor="end" fontSize={11} fill={color}>
                    {m.label}
                  </text>
                )}
              </g>
            );
          }
          if ((m.type === 'point' || m.type === 'text') && m.x !== undefined && m.y !== undefined) {
            return (
              <g key={i}>
                {m.type === 'point' && <circle cx={sx(m.x)} cy={sy(m.y)} r={5} fill={color} stroke="#fff" strokeWidth={2} />}
                {m.label && (
                  <text x={sx(m.x) + 8} y={sy(m.y) + (m.dy ?? 4)} fontSize={11} fill={color} fontWeight={600}>
                    {m.label}
                  </text>
                )}
              </g>
            );
          }
          return null;
        })}
        {/* 数据 */}
        {series.map((s, si) => {
          const color = colors[si];
          const pts = (s.points ?? []).map((p) => [sx(p[0]), sy(p[1])] as [number, number]);
          if (spec.type === 'bars') {
            return pts.map((p, i) => {
              const x = isCat ? p[0] - (barW * series.length) / 2 + si * barW : p[0] - barW / 2;
              const y0px = M.top + plotH;
              const top = Math.min(p[1], sy(Math.max(0, y0)));
              const h = Math.max(1, y0px - top);
              const v = s.points?.[i]?.[1];
              return (
                <g key={i}>
                  <rect x={x} y={top} width={barW} height={h} rx={3} fill={color} opacity={0.92}>
                    <title>{`${s.name ?? ''} ${s.points?.[i]?.[0]}: ${v}`}</title>
                  </rect>
                  {v !== undefined && (s.labels || pts.length <= 8) && (
                    <text x={x + barW / 2} y={top - 5} textAnchor="middle" fontSize={10.5} fill={NIPPON.aisumicha}>
                      {fmt(v)}
                    </text>
                  )}
                </g>
              );
            });
          }
          if (spec.type === 'scatter') {
            return pts.map((p, i) => (
              <circle key={i} cx={p[0]} cy={p[1]} r={5} fill={color} stroke="#fff" strokeWidth={1.5}>
                <title>{`${s.name ?? ''}: ${s.points?.[i]?.[0]}, ${s.points?.[i]?.[1]}`}</title>
              </circle>
            ));
          }
          const d = s.smooth ? catmullRom(pts) : pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
          return (
            <g key={si}>
              <path d={d} fill="none" stroke={color} strokeWidth={2.4} strokeDasharray={s.dashed ? '6 5' : undefined} strokeLinejoin="round" strokeLinecap="round" />
              {pts.map((p, i) => (
                <circle key={i} cx={p[0]} cy={p[1]} r={3.8} fill={color} stroke="#fff" strokeWidth={1.5}>
                  <title>{`${s.name ?? ''} ${s.points?.[i]?.[0]}: ${s.points?.[i]?.[1]}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
        {/* 图例：按文字实际宽度排布，放不下就换行 */}
        {showLegend && (
          <g>
            {series.reduce<{ x: number; y: number; items: { s: (typeof series)[number]; i: number; x: number; y: number }[] }>(
              (acc, s, i) => {
                const w = [...String(s.name ?? '')].reduce((a, ch) => a + (/[\u2e80-\uffff]/.test(ch) ? 11.5 : 6.4), 0) + 46;
                if (acc.x + w > W - M.right && acc.items.length) {
                  acc.x = M.left;
                  acc.y += 17;
                }
                acc.items.push({ s, i, x: acc.x, y: acc.y });
                acc.x += w;
                return acc;
              },
              { x: M.left, y: 14, items: [] },
            ).items.map(({ s, i, x, y }) => (
              <g key={i} transform={`translate(${x}, ${y})`}>
                <line x1={0} x2={18} y1={0} y2={0} stroke={colors[i]} strokeWidth={3} strokeDasharray={s.dashed ? '5 4' : undefined} />
                <text x={24} y={4} fontSize={11.5} fill={NIPPON.aisumicha}>
                  {s.name}
                </text>
              </g>
            ))}
          </g>
        )}
      </svg>
      {spec.caption && <p className="viz__caption">{spec.caption}</p>}
    </figure>
  );
}
