/**
 * 内容加载层。
 *
 * - 分类树：content/tree.json
 * - 文章：content/articles/<slug>/index.md（frontmatter + Markdown 正文）
 * - 图片：content/articles/<slug>/images/*（在 Markdown 里用 ./images/xxx.png 引用）
 *
 * 所有内容在构建期通过 Vite 的 import.meta.glob 打进包里，新增文章后重新 build 即可。
 */
import treeJson from '../../content/tree.json';
import { CATEGORY_FALLBACKS, deepAccent, resolveColor } from './nippon';

export type NodeKind = 'root' | 'category' | 'article';

/** 首页知识图谱里叶子的颜色：绿 / 橙 / 红（写在 tree.json 一级节点的 `leaf` 字段上，往下继承） */
export type LeafTone = 'green' | 'orange' | 'red';

export interface CategoryRaw {
  id: string;
  name: string;
  description?: string;
  color?: string;
  leaf?: LeafTone;
  children?: CategoryRaw[];
}

export interface Category extends CategoryRaw {
  children: Category[];
  depth: number;
  /** 所属领域的叶子色（自身没写则继承父级，根默认绿） */
  leafTone: LeafTone;
  hex: string;
  /** 可作文字颜色的深色版本（分类色太浅时取同色系深色） */
  ink: string;
  parentId?: string;
  /** 子树内（含自身分类下的）文章数量 */
  articleCount: number;
}

export interface ArticleMeta {
  slug: string;
  title: string;
  /** 所属分类节点 id（必须是 tree.json 里已有的分类） */
  parent: string;
  link?: string;
  venue?: string;
  date?: string;
  tags: string[];
  summary?: string;
  authors?: string;
}

export interface Article extends ArticleMeta {
  body: string;
  /** 文件名 -> 打包后的 URL */
  images: Record<string, string>;
}

/** 图谱 / 抽屉共用的扁平节点 */
export interface GraphNode {
  id: string;
  name: string;
  kind: NodeKind;
  depth: number;
  hex: string;
  parentId?: string;
  route: string;
  summary?: string;
  leaf: LeafTone;
}

export interface GraphLink {
  source: string;
  target: string;
}

// ---------------------------------------------------------------------------
// frontmatter 解析（只支持本站用到的子集：key: value、引号、[a, b] 数组）
// ---------------------------------------------------------------------------
export function parseFrontmatter(raw: string): { meta: Record<string, string | string[]>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
  if (!m) return { meta: {}, body: raw };
  const meta: Record<string, string | string[]> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const mm = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line.trim());
    if (!mm) continue;
    const key = mm[1];
    let value = mm[2].trim();
    if (value.startsWith('[') && value.endsWith(']')) {
      meta[key] = value
        .slice(1, -1)
        .split(',')
        .map((s) => unquote(s.trim()))
        .filter(Boolean);
      continue;
    }
    // 行内注释：venue: NeurIPS 2026 # note
    const hash = value.indexOf(' #');
    if (hash >= 0) value = value.slice(0, hash).trim();
    meta[key] = unquote(value);
  }
  return { meta, body: raw.slice(m[0].length) };
}

function unquote(s: string): string {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

// ---------------------------------------------------------------------------
// 构建期加载
// ---------------------------------------------------------------------------
const articleFiles = import.meta.glob('../../content/articles/*/index.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const imageFiles = import.meta.glob(
  '../../content/articles/*/images/*.{png,jpg,jpeg,gif,svg,webp,PNG,JPG,JPEG}',
  { query: '?url', import: 'default', eager: true },
) as Record<string, string>;

function slugOf(path: string): string {
  return path.split('/').slice(-2, -1)[0];
}

function normalizeCategory(
  node: CategoryRaw,
  depth: number,
  parentId: string | undefined,
  fallbackIndex: number,
  out: Map<string, Category>,
  parentTone: LeafTone,
): Category {
  const colorKey = node.color ?? CATEGORY_FALLBACKS[fallbackIndex % CATEGORY_FALLBACKS.length];
  const cat: Category = {
    ...node,
    color: colorKey,
    children: [],
    depth,
    hex: resolveColor(colorKey, node.id === 'root' ? 'rikancha' : undefined),
    ink: '',
    parentId,
    articleCount: 0,
    leafTone: node.leaf ?? parentTone,
  };
  cat.ink = deepAccent(cat.hex);
  out.set(cat.id, cat);
  cat.children = (node.children ?? []).map((child, i) =>
    normalizeCategory(child, depth + 1, cat.id, i, out, cat.leafTone),
  );
  return cat;
}

export const categories = new Map<string, Category>();
export const tree: Category = normalizeCategory(treeJson.root as CategoryRaw, 0, undefined, 0, categories, 'green');

export const articles: Article[] = Object.entries(articleFiles)
  .map(([path, raw]) => {
    const slug = slugOf(path);
    const { meta, body } = parseFrontmatter(raw);
    const images: Record<string, string> = {};
    for (const [ipath, url] of Object.entries(imageFiles)) {
      if (ipath.includes(`/articles/${slug}/images/`)) {
        images[ipath.split('/').pop() ?? ''] = url;
      }
    }
    return {
      slug,
      title: str(meta.title, slug),
      parent: str(meta.parent, 'root'),
      link: str(meta.link, ''),
      venue: str(meta.venue, ''),
      date: str(meta.date, ''),
      tags: Array.isArray(meta.tags) ? meta.tags : typeof meta.tags === 'string' ? [meta.tags] : [],
      summary: str(meta.summary, ''),
      authors: str(meta.authors, ''),
      body,
      images,
    } satisfies Article;
  })
  .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));

function str(v: string | string[] | undefined, fallback: string): string {
  if (typeof v === 'string') return v;
  return fallback;
}

// 统计每个分类子树内的文章数
for (const a of articles) {
  let cur = categories.get(a.parent);
  if (!cur) {
    console.warn(`[content] 文章 ${a.slug} 的 parent="${a.parent}" 不在 tree.json 中，已挂到根节点`);
    a.parent = tree.id;
    cur = categories.get(tree.id);
  }
  while (cur) {
    cur.articleCount += 1;
    cur = cur.parentId ? categories.get(cur.parentId) : undefined;
  }
}

// ---------------------------------------------------------------------------
// 图谱模型
// ---------------------------------------------------------------------------
export const graphNodes: GraphNode[] = [];
export const graphLinks: GraphLink[] = [];

for (const cat of preOrder(tree)) {
  graphNodes.push({
    id: cat.id,
    name: cat.name,
    kind: cat.id === tree.id ? 'root' : 'category',
    depth: cat.depth,
    hex: cat.hex,
    parentId: cat.parentId,
    route: cat.id === tree.id ? '/' : `/c/${cat.id}`,
    summary: cat.description,
    leaf: cat.leafTone,
  });
  if (cat.parentId) graphLinks.push({ source: cat.parentId, target: cat.id });
}

const articleParentIds = new Set<string>();
for (const a of articles) {
  const parent = categories.get(a.parent) ?? tree;
  graphNodes.push({
    id: a.slug,
    name: a.title,
    kind: 'article',
    depth: parent.depth + 1,
    hex: resolveColor('kokikuchinashi'),
    parentId: parent.id,
    route: `/a/${a.slug}`,
    summary: a.summary,
    leaf: parent.leafTone,
  });
  graphLinks.push({ source: parent.id, target: a.slug });
  articleParentIds.add(parent.id);
}

export const nodeById = new Map(graphNodes.map((n) => [n.id, n]));
export const articleBySlug = new Map(articles.map((a) => [a.slug, a]));
export const articlesOf = (categoryId: string): Article[] => articles.filter((a) => a.parent === categoryId);

export function* preOrder(node: Category): Generator<Category> {
  yield node;
  for (const c of node.children) yield* preOrder(c);
}

/** 从某分类到根的链（根在前） */
export function ancestry(categoryId: string): Category[] {
  const chain: Category[] = [];
  let cur = categories.get(categoryId);
  while (cur) {
    chain.unshift(cur);
    cur = cur.parentId ? categories.get(cur.parentId) : undefined;
  }
  return chain;
}

/** 祖先 + 自己 + 所有后代，用于图谱 hover 时高亮 */
export function neighborhood(id: string): Set<string> {
  const set = new Set<string>([id]);
  let cur = nodeById.get(id);
  while (cur?.parentId) {
    set.add(cur.parentId);
    cur = nodeById.get(cur.parentId);
  }
  const childrenOf = new Map<string, string[]>();
  for (const l of graphLinks) {
    const arr = childrenOf.get(l.source) ?? [];
    arr.push(l.target);
    childrenOf.set(l.source, arr);
  }
  const stack = [id];
  while (stack.length) {
    const top = stack.pop()!;
    for (const c of childrenOf.get(top) ?? []) {
      if (!set.has(c)) {
        set.add(c);
        stack.push(c);
      }
    }
  }
  return set;
}

/** 图谱里节点所在分类链的第一个一级分类（决定分类配色继承） */
export function topCategoryOf(node: GraphNode): Category | undefined {
  const chain = ancestry(node.parentId ?? node.id);
  return chain.find((c) => c.depth === 1);
}
