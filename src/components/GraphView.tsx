import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationNodeDatum,
} from 'd3-force';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import 'd3-transition';
import { hierarchy, tree as d3tree } from 'd3-hierarchy';
import {
  articles,
  categories,
  graphLinks,
  graphNodes,
  neighborhood,
  tree as contentTree,
  type GraphNode,
} from '../lib/content';
import { NIPPON, readableOn } from '../lib/nippon';

interface SimNode extends SimulationNodeDatum {
  id: string;
  name: string;
  kind: GraphNode['kind'];
  depth: number;
  hex: string;
  route: string;
  r: number;
  /** 径向树布局给出的锚点，力的作用下向它靠拢 */
  ax: number;
  ay: number;
  count: number;
  summary?: string;
}

interface SimLink {
  source: string | SimNode;
  target: string | SimNode;
}

const radiusOf = (n: GraphNode): number =>
  n.kind === 'root' ? 42 : n.kind === 'category' ? (n.depth <= 1 ? 24 : 19) : 10;

const labelWidth = (n: SimNode): number => (n.kind === 'root' ? 0 : Math.min(n.name.length, 18) * 13 + 16);

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/** 用径向树布局给每个节点一个初始锚点，让力导向图保持"树"的整体结构 */
function radialAnchors(nodes: SimNode[]): void {
  const childrenOf = new Map<string, SimNode[]>();
  for (const l of graphLinks) {
    const child = nodes.find((n) => n.id === l.target);
    if (child) {
      const arr = childrenOf.get(l.source) ?? [];
      arr.push(child);
      childrenOf.set(l.source, arr);
    }
  }
  const build = (n: SimNode): unknown => ({ id: n.id, children: (childrenOf.get(n.id) ?? []).map(build) });
  const root = nodes.find((n) => n.kind === 'root') ?? nodes[0];
  const h = hierarchy<{ id: string }>(build(root) as { id: string }, (d) =>
    ((d as { children?: unknown[] }).children ?? []) as never[],
  );
  const maxDepth = Math.max(1, ...nodes.map((n) => n.depth));
  const R = 150 + 95 * maxDepth;
  d3tree<{ id: string }>().size([2 * Math.PI, R]).separation((a, b) => (a.parent === b.parent ? 1.25 : 1.6))(h as never);
  const pos = new Map(h.descendants().map((d) => [d.data.id, d]));
  for (const n of nodes) {
    const d = pos.get(n.id);
    const theta = (d?.x ?? 0) - Math.PI / 2;
    const rad = d?.y ?? 0;
    n.ax = rad * Math.cos(theta);
    n.ay = rad * Math.sin(theta);
    // 初始画布 800×600，先把节点放在画布中心附近，避免首帧聚在左上角
    n.x = n.ax + 400 + (Math.random() - 0.5) * 4;
    n.y = n.ay + 300 + (Math.random() - 0.5) * 4;
  }
}

export default function GraphView() {
  const navigate = useNavigate();
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const simRef = useRef<Simulation<SimNode, SimLink> | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [, setTick] = useState(0);
  const [tf, setTf] = useState<ZoomTransform>(zoomIdentity);
  const [settled, setSettled] = useState(0);
  // 用户一旦拖拽 / 缩放过，就不再自动调整视图
  const interacted = useRef(false);
  const programmatic = useRef(false);
  const heroRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const dragRef = useRef<{ id: string; moved: boolean } | null>(null);
  const lastDragMoved = useRef(false);
  const centerRef = useRef({ x: size.w / 2, y: size.h / 2 });
  centerRef.current = { x: size.w / 2, y: size.h / 2 };
  const tfRef = useRef(tf);
  tfRef.current = tf;

  const nodes = useMemo<SimNode[]>(() => {
    const ns = graphNodes.map((n) => ({
      id: n.id,
      name: n.name,
      kind: n.kind,
      depth: n.depth,
      hex: n.hex,
      route: n.route,
      r: radiusOf(n),
      ax: 0,
      ay: 0,
      x: 0,
      y: 0,
      count: n.kind === 'article' ? 0 : (categories.get(n.id)?.articleCount ?? 0),
      summary: n.summary,
    }));
    radialAnchors(ns);
    return ns;
  }, []);

  const links = useMemo<SimLink[]>(() => graphLinks.map((l) => ({ ...l })), []);

  // 尺寸自适应
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setSize({ w: Math.max(320, r.width), h: Math.max(320, r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 力导向模拟
  useEffect(() => {
    const sim = forceSimulation<SimNode, SimLink>(nodes)
      .force(
        'link',
        forceLink<SimNode, SimLink>(links)
          .id((d) => d.id)
          .distance((l) => {
            const t = l.target as SimNode;
            return t.depth <= 1 ? 210 : t.kind === 'category' ? 150 : 105;
          })
          .strength(0.5),
      )
      .force('charge', forceManyBody<SimNode>().strength((d) => (d.kind === 'root' ? -1400 : d.kind === 'category' ? -520 : -140)))
      .force('collide', forceCollide<SimNode>((d) => d.r + labelWidth(d) / 2 + 6).strength(0.9).iterations(2))
      .force('ax', forceX<SimNode>((d) => centerRef.current.x + d.ax).strength(0.05))
      .force('ay', forceY<SimNode>((d) => centerRef.current.y + d.ay).strength(0.05))
      .force('center', forceCenter<SimNode>(centerRef.current.x, centerRef.current.y))
      .alphaDecay(0.028)
      .on('tick', () => setTick((t) => t + 1))
      .on('end', () => setSettled((v) => v + 1));
    simRef.current = sim;
    sim.alpha(1).restart();
    return () => {
      sim.stop();
      simRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, links]);

  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  // 缩放 / 平移
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.35, 3])
      .on('zoom', (ev) => {
        // 自己调用的动画适配不算用户操作
        if (ev.sourceEvent && !programmatic.current) interacted.current = true;
        setTf(ev.transform);
      });
    zoomRef.current = z;
    select(svg).call(z).on('dblclick.zoom', null);
    return () => {
      select(svg).on('.zoom', null);
      zoomRef.current = null;
    };
  }, []);

  const fit = useCallback(
    (opts: { reheat?: boolean; animate?: boolean } = {}) => {
    const sim = simRef.current;
    const svg = svgRef.current;
    if (!sim || !svg) return;
    if (opts.reheat !== false && sim.alpha() < 0.2) sim.alpha(0.2).restart();
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const n of sim.nodes()) {
      const w = labelWidth(n) / 2;
      minX = Math.min(minX, (n.x ?? 0) - w);
      maxX = Math.max(maxX, (n.x ?? 0) + w);
      minY = Math.min(minY, (n.y ?? 0) - n.r - 4);
      maxY = Math.max(maxY, (n.y ?? 0) + n.r + (n.kind === 'root' ? 4 : 20));
    }
    // 四周留白按叠在画布上的控件实际位置来留：左上标题区、右上工具栏、右下图例（窄屏下图例隐藏）
    const wrap = wrapRef.current?.getBoundingClientRect();
    const rel = (el: HTMLElement | null) => {
      const r = el?.getBoundingClientRect();
      return r && wrap && r.width ? { left: r.left - wrap.left, top: r.top - wrap.top, right: r.right - wrap.left, bottom: r.bottom - wrap.top } : null;
    };
    const hero = rel(heroRef.current);
    const tools = rel(toolsRef.current);
    const legend = rel(legendRef.current);
    const inset = {
      top: (hero?.bottom ?? 24) + 28,
      right: tools ? size.w - tools.left + 20 : 40,
      bottom: legend ? size.h - legend.top + 20 : 60,
      left: 40,
    };
    const availW = Math.max(160, size.w - inset.left - inset.right);
    const availH = Math.max(160, size.h - inset.top - inset.bottom);
    const k = Math.min(1.4, Math.min(availW / Math.max(1, maxX - minX), availH / Math.max(1, maxY - minY)));
    const cx = inset.left + availW / 2;
    const cy = inset.top + availH / 2;
    const next = zoomIdentity.translate(cx - (k * (minX + maxX)) / 2, cy - (k * (minY + maxY)) / 2).scale(k);
    if (opts.animate && zoomRef.current) {
      programmatic.current = true;
      select(svg)
        .transition()
        .duration(600)
        .on('end interrupt cancel', () => {
          programmatic.current = false;
        })
        .call(zoomRef.current.transform, next);
    } else {
      setTf(next);
    }
    void sim;
  },
    [size],
  );

  // 布局初步展开（alpha ≤ 0.25）时先适配一次，避免开头几秒节点跑出视野
  const earlyFitted = useRef(false);
  useEffect(() => {
    const sim = simRef.current;
    if (earlyFitted.current || !sim || sim.alpha() > 0.25) return;
    earlyFitted.current = true;
    if (interacted.current) return;
    requestAnimationFrame(() => fit({ reheat: false, animate: true }));
  });

  // 力导向布局完全收敛后自动适配一次（带动画），保证没有节点压在图例 / 工具栏下面
  useEffect(() => {
    if (!settled || interacted.current) return;
    requestAnimationFrame(() => fit({ reheat: false, animate: true }));
  }, [settled, fit]);

  const zoomBy = (factor: number) => {
    const svg = svgRef.current;
    if (!svg || !zoomRef.current) return;
    zoomRef.current.scaleBy(select(svg), factor);
  };

  const toGraph = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    const t = tfRef.current;
    return {
      x: (clientX - (rect?.left ?? 0) - t.x) / t.k,
      y: (clientY - (rect?.top ?? 0) - t.y) / t.k,
    };
  };

  const onNodePointerDown = (id: string) => (ev: React.PointerEvent) => {
    const sim = simRef.current;
    const svg = svgRef.current;
    if (!sim || !svg) return;
    const n = sim.nodes().find((x) => x.id === id);
    if (!n) return;
    dragRef.current = { id, moved: false };
    lastDragMoved.current = false;
    interacted.current = true;
    svg.setPointerCapture(ev.pointerId);
    const p = toGraph(ev.clientX, ev.clientY);
    n.fx = p.x;
    n.fy = p.y;
    sim.alphaTarget(0.25).restart();
  };

  const onSvgPointerMove = (ev: React.PointerEvent) => {
    const d = dragRef.current;
    const sim = simRef.current;
    if (!d || !sim) return;
    const n = sim.nodes().find((x) => x.id === d.id);
    if (!n) return;
    const p = toGraph(ev.clientX, ev.clientY);
    const dist = Math.hypot(p.x - (n.fx ?? p.x), p.y - (n.fy ?? p.y));
    if (dist > 2) d.moved = true;
    n.fx = p.x;
    n.fy = p.y;
    if (sim.alpha() < 0.2) sim.alpha(0.2).restart();
  };

  const onSvgPointerUp = () => {
    const sim = simRef.current;
    lastDragMoved.current = !!dragRef.current?.moved;
    dragRef.current = null;
    if (sim) sim.alphaTarget(0);
  };

  const hot = useMemo(() => (hover ? neighborhood(hover) : null), [hover]);
  const stats = useMemo(() => {
    const domains = contentTree.children.length;
    const cats = categories.size - 1;
    return { domains, cats, articles: articles.length };
  }, []);

  const hoveredNode = hover ? nodes.find((n) => n.id === hover) : undefined;

  return (
    <div className="graph" ref={wrapRef}>
      <svg
        ref={svgRef}
        width={size.w}
        height={size.h}
        onPointerMove={onSvgPointerMove}
        onPointerUp={onSvgPointerUp}
        onPointerCancel={onSvgPointerUp}
        onPointerLeave={() => setHover(null)}
      >
        <g transform={`translate(${tf.x}, ${tf.y}) scale(${tf.k})`}>
          {links.map((l, i) => {
            const s = l.source as SimNode;
            const t = l.target as SimNode;
            const isHot = !!hot && hot.has(s.id) && hot.has(t.id);
            const isDim = !!hot && !(hot.has(s.id) && hot.has(t.id));
            return (
              <line
                key={i}
                className={`graph__link ${isHot ? 'graph__link--hot' : ''} ${isDim ? 'graph__link--dim' : ''}`}
                x1={s.x}
                y1={s.y}
                x2={t.x}
                y2={t.y}
              />
            );
          })}
          {nodes.map((n) => {
            const isHot = !!hot && hot.has(n.id);
            const isDim = !!hot && !isHot;
            const cls = `graph__node ${isHot ? 'graph__node--hot' : ''} ${isDim ? 'graph__node--dim' : ''}`;
            const onClick = () => {
              if (lastDragMoved.current) {
                lastDragMoved.current = false;
                return;
              }
              navigate(n.route);
            };
            return (
              <g
                key={n.id}
                className={cls}
                transform={`translate(${n.x ?? 0}, ${n.y ?? 0})`}
                onPointerDown={onNodePointerDown(n.id)}
                onPointerUp={(ev) => {
                  ev.stopPropagation();
                  onSvgPointerUp();
                }}
                onClick={onClick}
                onMouseEnter={() => setHover(n.id)}
                onMouseLeave={() => setHover((h) => (h === n.id ? null : h))}
                role="link"
                aria-label={n.name}
              >
                <circle r={n.r} fill={n.hex} />
                {n.kind === 'root' && (
                  <text className="graph__label graph__label--root" dy="5">
                    {n.name}
                  </text>
                )}
                {n.kind === 'category' && (
                  <>
                    <circle r={n.r - 5} fill={readableOn(n.hex)} opacity={0.18} />
                    <text className="graph__label" dy={n.r + 15} fill={isHot ? NIPPON.rikancha : undefined}>
                      {truncate(n.name, 18)}
                    </text>
                    {n.count > 0 && (
                      <g transform={`translate(${n.r * 0.72}, ${-n.r * 0.72})`}>
                        <circle className="graph__badge-bg" r={9} />
                        <text className="graph__badge" dy="3.5" textAnchor="middle">
                          {n.count}
                        </text>
                      </g>
                    )}
                  </>
                )}
                {n.kind === 'article' && (
                  <text className="graph__label" dy={n.r + 14} fontSize={12} fill={isHot ? NIPPON.rikancha : undefined}>
                    {truncate(n.name.split('：')[0], 16)}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      <div className="graph__hero" ref={heroRef}>
        <h1>{contentTree.name}</h1>
        <p>
          {stats.domains} 个领域 · {stats.cats} 个分类 · {stats.articles} 篇解读
        </p>
        <small>拖拽节点调整位置，滚轮缩放，悬停高亮路径，点击节点进入对应页面</small>
      </div>

      <div className="graph__tools" ref={toolsRef}>
        <button onClick={() => zoomBy(1.25)} title="放大" aria-label="放大">
          +
        </button>
        <button onClick={() => zoomBy(0.8)} title="缩小" aria-label="缩小">
          −
        </button>
        <button onClick={() => fit()} title="适配视图" aria-label="适配视图">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
          </svg>
        </button>
      </div>

      <div className="graph__legend" ref={legendRef}>
        <div>
          <i style={{ background: NIPPON.rikancha }} />
          根节点
        </div>
        {contentTree.children.map((c) => (
          <div key={c.id}>
            <i style={{ background: c.hex }} />
            {c.name}
          </div>
        ))}
        <div>
          <i style={{ background: NIPPON.kokikuchinashi }} />
          知识点解读
        </div>
      </div>

      {hoveredNode && (
        <div
          className="graph__tipcard"
          style={{
            left: Math.min(size.w - 300, Math.max(8, tf.x + (hoveredNode.x ?? 0) * tf.k + 16)),
            top: Math.min(size.h - 120, Math.max(8, tf.y + (hoveredNode.y ?? 0) * tf.k + 16)),
          }}
        >
          <strong>{hoveredNode.name}</strong>
          <span>
            {hoveredNode.kind === 'article' ? '知识点解读' : hoveredNode.kind === 'root' ? '根节点' : `${hoveredNode.count} 篇解读`}
          </span>
          {hoveredNode.summary && <p>{hoveredNode.summary}</p>}
          <em>点击进入 →</em>
        </div>
      )}
    </div>
  );
}
