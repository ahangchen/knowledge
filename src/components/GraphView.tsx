import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import 'd3-transition';
import { articlesOf, neighborhood, tree as contentTree, type Category, type GraphNode, type LeafTone } from '../lib/content';
import { LEAF_TONES, NIPPON, alpha, resolveColor } from '../lib/nippon';

/**
 * 首页知识图谱：一棵自下而上生长的树。
 * - 根节点在底部正中，是树干；一级节点往上长，是树枝；文章是叶子，颜色（绿 / 橙 / 红）由所属领域决定，
 *   绿色画成叶子，橙色 / 红色画成小花；还没有文章的分类，枝头用所属领域的颜色点一个「芽」。
 * - 布局是确定性的：父节点居中在首末两个子节点之间，兄弟子树按「节点 + 标签」的实际占位错开。
 * - 支持缩放 / 平移、悬停高亮一条枝叶路径、点击进入对应页面。
 */

interface TNode {
  id: string;
  name: string;
  kind: GraphNode['kind'];
  /** 根 = 0，一级 = 1 …… */
  depth: number;
  route: string;
  summary?: string;
  /** 子树内的文章数（分类节点） */
  count: number;
  /** 所属领域的叶子色；分类节点用它画「芽」 */
  tone: LeafTone;
  parent?: TNode;
  children: TNode[];
  // ---- 布局 ----
  r: number;
  fs: number;
  label: string;
  /** true：标签在节点右侧（中间节点）；false：标签在节点上方（叶子与末端分类） */
  side: boolean;
  /** 节点 + 标签的占位矩形，相对节点中心 */
  box: { l: number; t: number; r: number; b: number };
  x: number;
  y: number;
}

const TRUNK = 190; // 根 → 一级节点的垂直距离
const TRUNK_LEN = 46; // 树干可见长度
// 分类 → 子分类 / 文章的垂直距离。所有层用同一个距离：相邻子树的节点才不会交错到同一高度，
// 甩得很开的枝条才不会穿过别人的节点。不要调得太大（曾用 128，用户反馈枝比树干长）；也不要按子树宽度分层设不同距离，相邻子树的节点会交错到同一高度、枝条穿过别人的节点
const GAP = 92;
const GAP_X = 28; // 兄弟子树之间的最小水平间距
const GAP_Y = 6; // 判定两个节点是否处在同一高度的余量
// 一级末端枝条的长短略有参差，像真的树枝；只有不带的子节点的枝条才用，不影响更深层的布局
const TIP_JITTER = [0, -14, 8, -10, 6, -16, 10, -6, 12];

const CJK = /[\u2e80-\uffff]/;

function textWidth(s: string, fs: number): number {
  let w = 0;
  for (const ch of s) w += CJK.test(ch) ? fs : fs * 0.56;
  return w;
}

/** 按显示宽度截断（一个汉字记 1，拉丁字符记 0.56） */
function clip(s: string, maxUnits: number): string {
  let u = 0;
  let out = '';
  for (const ch of s) {
    const w = CJK.test(ch) ? 1 : 0.56;
    if (u + w > maxUnits) return out.trimEnd().slice(0, -1) + '…';
    u += w;
    out += ch;
  }
  return out;
}

function makeNode(
  id: string,
  name: string,
  kind: GraphNode['kind'],
  depth: number,
  route: string,
  summary: string | undefined,
  tone: LeafTone,
  count: number,
  children: TNode[],
): TNode {
  const n: TNode = {
    id,
    name,
    kind,
    depth,
    route,
    summary,
    tone,
    count,
    children,
    r: 0,
    fs: 12,
    label: '',
    side: false,
    box: { l: 0, t: 0, r: 0, b: 0 },
    x: 0,
    y: 0,
  };
  n.r = kind === 'root' ? 13 : kind === 'category' ? (depth <= 1 ? 9 : 7) : 6.5;
  n.fs = kind === 'root' ? 15 : kind === 'article' ? 12 : depth <= 1 ? 12.5 : 11.5;
  n.label = kind === 'article' ? clip(name.split('：')[0], 14) : clip(name, 16);
  n.side = kind === 'category' && children.length > 0;
  const w = textWidth(n.label, n.fs);
  if (kind === 'root') {
    const hw = Math.max(n.r + 6, w / 2 + 6);
    n.box = { l: -hw, t: -TRUNK_LEN - 8, r: hw, b: n.r + 40 };
  } else if (n.side) {
    // 左上角要放文章数角标
    n.box = { l: -(n.r + 4), t: -(n.r * 0.78 + 9), r: n.r + 10 + w + 4, b: n.r + 2 };
  } else {
    const hw = Math.max(n.r + 6, w / 2 + 6);
    n.box = { l: -hw, t: -(n.r + 8 + n.fs), r: hw, b: n.r + 2 };
  }
  for (const c of children) c.parent = n;
  return n;
}

function buildTree(cat: Category): TNode {
  const leaves = articlesOf(cat.id).map((a) =>
    makeNode(a.slug, a.title, 'article', cat.depth + 1, `/a/${a.slug}`, a.summary, cat.leafTone, 0, []),
  );
  const branches = cat.children.map(buildTree);
  const isRoot = cat.id === contentTree.id;
  return makeNode(
    cat.id,
    cat.name,
    isRoot ? 'root' : 'category',
    cat.depth,
    isRoot ? '/' : `/c/${cat.id}`,
    cat.description,
    cat.leafTone,
    cat.articleCount,
    [...branches, ...leaves],
  );
}

function collect(n: TNode, out: TNode[] = []): TNode[] {
  out.push(n);
  for (const c of n.children) collect(c, out);
  return out;
}

function layoutTree(root: TNode): { minX: number; maxX: number; minY: number; maxY: number } {
  // 1. 纵向：按深度排
  const assignY = (n: TNode) => {
    n.children.forEach((c, i) => {
      c.y = n.y - (n.depth === 0 ? TRUNK : GAP);
      if (n.depth === 0 && c.kind === 'category' && c.children.length === 0) c.y += TIP_JITTER[i % TIP_JITTER.length];
      assignY(c);
    });
  };
  root.y = 0;
  assignY(root);

  // 2. 横向：后序遍历。子树内部先排好（子树根在 x = 0），再和左边的兄弟子树按占位错开
  const shift = (n: TNode, dx: number) => {
    n.x += dx;
    for (const c of n.children) shift(c, dx);
  };
  const place = (n: TNode) => {
    n.x = 0;
    const placed: TNode[] = [];
    for (const c of n.children) {
      place(c);
      const own = collect(c);
      let dx = 0;
      if (placed.length) {
        let need: number | null = null;
        for (const a of own)
          for (const b of placed) {
            // 只有高度范围重叠的节点才需要水平错开（末端分类可以缩到旁边子分类的标签下方）
            if (a.y + a.box.t < b.y + b.box.b + GAP_Y && b.y + b.box.t < a.y + a.box.b + GAP_Y) {
              const d = b.x + b.box.r + GAP_X - (a.x + a.box.l);
              if (need === null || d > need) need = d;
            }
          }
        dx = need ?? 0;
      }
      shift(c, dx);
      placed.push(...own);
    }
    if (n.children.length) {
      // 父节点居中在首末两个子节点之间
      const first = n.children[0];
      const last = n.children[n.children.length - 1];
      const center = (first.x + last.x) / 2;
      for (const c of n.children) shift(c, -center);
    }
  };
  place(root);

  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const n of collect(root)) {
    minX = Math.min(minX, n.x + n.box.l);
    maxX = Math.max(maxX, n.x + n.box.r);
    minY = Math.min(minY, n.y + n.box.t);
    maxY = Math.max(maxY, n.y + n.box.b);
  }
  return { minX, maxX, minY, maxY };
}

/**
 * 枝条：从父节点顶端出发，落到子节点底端，两端都是竖直方向。
 * 两端各有一小段竖直的枝，中间用 S 形曲线过渡，接近一条斜着的树枝。
 */
function linkPath(p: TNode, c: TNode): string {
  const y0 = p.kind === 'root' ? p.y - TRUNK_LEN + 6 : p.y - p.r;
  const y1 = c.y + c.r;
  const gap = y0 - y1;
  const leadC = Math.min(8, gap * 0.2);
  // 父节点一侧：只有当它的兄弟里有文章（标签在节点上方，高约 30）时，才需要先竖直走过标签的高度，
  // 否则曲线会扫到旁边那片叶子的标签；其余情况很快就开始弯，枝条更自然
  const siblingLeaf = p.parent?.children.some((c) => c.kind === 'article') ?? false;
  const leadP = p.kind === 'root' ? 8 : siblingLeaf ? Math.min(30, gap * 0.28) : 10;
  const ya = y0 - leadP;
  const yb = y1 + leadC;
  const mid = (ya + yb) / 2;
  return `M${p.x},${y0} L${p.x},${ya} C${p.x},${mid} ${c.x},${mid} ${c.x},${yb} L${c.x},${y1}`;
}

const strokeWidthOf = (c: TNode): number => (c.depth <= 1 ? 7 : c.kind === 'category' ? 3.2 : 1.8);

export default function GraphView() {
  const navigate = useNavigate();
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [tf, setTf] = useState<ZoomTransform>(zoomIdentity);
  // 用户一旦拖拽 / 缩放过，就不再自动调整视图
  const interacted = useRef(false);
  const programmatic = useRef(false);
  const heroRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const tfRef = useRef(tf);
  tfRef.current = tf;

  const { list, bounds } = useMemo(() => {
    const root = buildTree(contentTree);
    const bounds = layoutTree(root);
    return { root, list: collect(root), bounds };
  }, []);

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

  const computeFit = useCallback(() => {
    const wrap = wrapRef.current?.getBoundingClientRect();
    const rel = (el: HTMLElement | null) => {
      const r = el?.getBoundingClientRect();
      return r && wrap && r.width ? { left: r.left - wrap.left, top: r.top - wrap.top, right: r.right - wrap.left, bottom: r.bottom - wrap.top } : null;
    };
    // 四周留白按叠在画布上的控件实际位置来留：左上标题区、右上工具栏、右下图例（窄屏下图例隐藏）
    const hero = rel(heroRef.current);
    const tools = rel(toolsRef.current);
    const legend = rel(legendRef.current);
    const narrow = size.w < 640;
    const inset = {
      top: (narrow ? (hero?.bottom ?? 24) + 8 : (hero?.bottom ?? 24) + 24),
      right: tools && !narrow ? size.w - tools.left + 20 : narrow ? 14 : 40,
      bottom: legend ? size.h - legend.top + 20 : narrow ? 18 : 60,
      left: narrow ? 14 : 40,
    };
    const { minX, maxX, minY, maxY } = bounds;
    const availW = Math.max(160, size.w - inset.left - inset.right);
    const kw = availW / Math.max(1, maxX - minX);
    // 图例在右下角：树的最底下只有居中的树干和根标签，不用把整条图例带都让出来，
    // 只要求最低的一级枝头高于图例顶端（树很矮、缩得很小时才会触发）
    const spanY = Math.max(1, maxY - minY);
    if (legend) {
      inset.bottom = 52;
      for (let i = 0; i < 3; i++) {
        const availH = Math.max(160, size.h - inset.top - inset.bottom);
        const kk = Math.max(0.5, Math.min(1.15, kw, availH / spanY));
        const treeBottom = inset.top + availH / 2 + (kk * spanY) / 2;
        const deficit = treeBottom - kk * (TRUNK + 34) - (legend.top - 10); // > 0 表示最低的一级枝头会压到图例
        if (deficit <= 0) break;
        inset.bottom += deficit;
      }
    }
    const availH = Math.max(160, size.h - inset.top - inset.bottom);
    const k = Math.min(1.15, kw, availH / spanY);
    const kk = Math.max(0.5, k);
    let cx = inset.left + availW / 2;
    const cy = inset.top + availH / 2;
    // 根节点在布局坐标的 x = 0，整棵树按 bounds 的居中摆放时，树干脚下的地面椭圆（rx = 110）
    // 右端可能探进右下角图例：保持它在图例左侧（留 12px），不够就把整棵树往左挪
    if (legend && !narrow) {
      const rootX = cx - (kk * (minX + maxX)) / 2;
      const over = rootX + kk * 110 + 12 - legend.left;
      if (over > 0) cx -= over;
    }
    return zoomIdentity.translate(cx - (kk * (minX + maxX)) / 2, cy - (kk * (minY + maxY)) / 2).scale(kk);
  }, [size, bounds]);

  const applyFit = useCallback(
    (animate: boolean) => {
      const svg = svgRef.current;
      if (!svg) return;
      const next = computeFit();
      if (animate && zoomRef.current) {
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
    },
    [computeFit],
  );

  // 首次直接定位；之后尺寸变化（或字体加载完成导致标题区高度变化）且用户没操作过时，带动画重新适配
  const firstFit = useRef(false);
  useEffect(() => {
    if (firstFit.current) {
      if (!interacted.current) applyFit(true);
      return;
    }
    firstFit.current = true;
    applyFit(false);
    document.fonts?.ready.then(() => {
      if (!interacted.current) applyFit(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);

  const zoomBy = (factor: number) => {
    const svg = svgRef.current;
    if (!svg || !zoomRef.current) return;
    interacted.current = true;
    zoomRef.current.scaleBy(select(svg), factor);
  };

  const hot = useMemo(() => (hover ? neighborhood(hover) : null), [hover]);
  const stats = useMemo(() => {
    const domains = contentTree.children.length;
    let cats = 0;
    for (const c of contentTree.children) {
      const stack = [c];
      while (stack.length) {
        const top = stack.pop()!;
        cats += 1;
        stack.push(...top.children);
      }
    }
    return { domains, cats, articles: contentTree.articleCount };
  }, []);

  const toneGroups = useMemo(() => {
    const g: Record<LeafTone, string[]> = { green: [], orange: [], red: [] };
    for (const c of contentTree.children) g[c.leafTone].push(c.name);
    return (['green', 'orange', 'red'] as LeafTone[]).filter((t) => g[t].length).map((t) => ({ tone: t, names: g[t] }));
  }, []);

  const hoveredNode = hover ? list.find((n) => n.id === hover) : undefined;
  const TRUNK_HEX = NIPPON.tobi;
  const BRANCH_HEX = NIPPON.suzumecha;

  return (
    <div className="graph" ref={wrapRef}>
      <svg ref={svgRef} width={size.w} height={size.h}>
        <g transform={`translate(${tf.x}, ${tf.y}) scale(${tf.k})`}>
          {list
            .filter((n) => n.parent)
            .map((n) => {
              const p = n.parent!;
              const isHot = !!hot && hot.has(p.id) && hot.has(n.id);
              const isDim = !!hot && !isHot;
              return (
                <path
                  key={`e-${n.id}`}
                  className={`graph__link ${isDim ? 'graph__link--dim' : ''}`}
                  d={linkPath(p, n)}
                  stroke={n.depth <= 1 ? TRUNK_HEX : BRANCH_HEX}
                  strokeWidth={strokeWidthOf(n) + (isHot ? 1.4 : 0)}
                />
              );
            })}
          {list.map((n) => {
            const isHot = !!hot && hot.has(n.id);
            const isDim = !!hot && !isHot;
            const cls = `graph__node graph__node--${n.kind} ${isHot ? 'graph__node--hot' : ''} ${isDim ? 'graph__node--dim' : ''}`;
            const leaf = resolveColor(LEAF_TONES[n.tone]);
            return (
              <g
                key={n.id}
                className={cls}
                transform={`translate(${n.x}, ${n.y})`}
                onClick={() => navigate(n.route)}
                onMouseEnter={() => setHover(n.id)}
                onMouseLeave={() => setHover((h) => (h === n.id ? null : h))}
                role="link"
                tabIndex={0}
                aria-label={n.name}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    navigate(n.route);
                  }
                }}
              >
                {n.kind === 'root' && (
                  <>
                    <ellipse className="graph__ground" cx={0} cy={n.r} rx={110} ry={7} fill={alpha(TRUNK_HEX, 0.1)} />
                    <polygon
                      className="graph__trunk"
                      points={`-9,4 -5.5,${-TRUNK_LEN} 5.5,${-TRUNK_LEN} 9,4`}
                      fill={TRUNK_HEX}
                    />
                    <circle className="graph__body" r={n.r} fill={TRUNK_HEX} />
                    <text className="graph__label graph__label--root" y={n.r + 23}>
                      {n.name}
                    </text>
                  </>
                )}
                {n.kind === 'category' && (
                  <>
                    <circle className="graph__body" r={n.r} fill={BRANCH_HEX} />
                    {n.children.length === 0 ? (
                      <>
                        <circle className="graph__bud" r={n.r - 3.2} fill={leaf} />
                        <circle className="graph__bud-core" r={1.5} fill={NIPPON.gofun} opacity={0.8} />
                      </>
                    ) : (
                      <circle r={Math.max(2, n.r - 5)} fill={NIPPON.gofun} opacity={0.18} />
                    )}
                    <text
                      className={`graph__label graph__label--cat ${n.side ? 'graph__label--side' : 'graph__label--above'}`}
                      x={n.side ? n.r + 10 : 0}
                      y={n.side ? n.fs * 0.36 : -(n.r + 8)}
                      fontSize={n.fs}
                    >
                      {n.label}
                    </text>
                    {n.count > 0 && (
                      <g transform={`translate(${-n.r * 0.78 - 1.5}, ${-n.r * 0.78 - 1.5})`}>
                        <circle className="graph__badge-bg" r={6.5} />
                        <text className="graph__badge" dy="3.2" textAnchor="middle">
                          {n.count}
                        </text>
                      </g>
                    )}
                  </>
                )}
                {n.kind === 'article' && (
                  <>
                    <circle r={n.r + 6} fill={leaf} opacity={0.18} />
                    {n.tone === 'green' ? (
                      <>
                        <circle className="graph__body graph__leaf" r={n.r} fill={leaf} />
                        <circle cx={-n.r * 0.32} cy={-n.r * 0.36} r={1.8} fill={NIPPON.gofun} opacity={0.6} />
                      </>
                    ) : (
                      // 橙色、红色的叶子画成一朵五瓣小花
                      [0, 1, 2, 3, 4].map((i) => {
                        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
                        return <circle key={i} className="graph__body graph__petal" cx={Math.cos(a) * 4.6} cy={Math.sin(a) * 4.6} r={3.7} fill={leaf} />;
                      })
                    )}
                    {n.tone !== 'green' && <circle r={2.1} fill={NIPPON.gofun} opacity={0.9} />}
                    <text className="graph__label graph__label--leaf" y={-(n.r + 9)} fontSize={n.fs}>
                      {n.label}
                    </text>
                  </>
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
        <small>悬停高亮一条枝叶路径，点击节点进入对应页面；滚轮缩放，拖动平移</small>
      </div>

      <div className="graph__tools" ref={toolsRef}>
        <button onClick={() => zoomBy(1.25)} title="放大" aria-label="放大">
          +
        </button>
        <button onClick={() => zoomBy(0.8)} title="缩小" aria-label="缩小">
          −
        </button>
        <button
          onClick={() => {
            interacted.current = false;
            applyFit(true);
          }}
          title="适配视图"
          aria-label="适配视图"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
          </svg>
        </button>
      </div>

      <div className="graph__legend" ref={legendRef}>
        <div>
          <i className="graph__legend-branch" />
          树干 / 树枝：领域与分类
        </div>
        {toneGroups.map((g) => (
          <div key={g.tone}>
            <i style={{ background: resolveColor(LEAF_TONES[g.tone]) }} />
            {g.tone === 'green' ? '绿叶' : g.tone === 'orange' ? '橙花' : '红花'}：{g.names.join(' · ')}
          </div>
        ))}
        <div>
          <i className="graph__legend-bud" />
          带色心的枝头：还没有文章的分类（芽）
        </div>
      </div>

      {hoveredNode && (
        <div
          className="graph__tipcard"
          style={{
            left: Math.min(size.w - 300, Math.max(8, tf.x + hoveredNode.x * tf.k + 16)),
            top: Math.min(size.h - 120, Math.max(8, tf.y + hoveredNode.y * tf.k + 16)),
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
