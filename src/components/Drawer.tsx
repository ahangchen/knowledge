import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ancestry, articleBySlug, articlesOf, tree, type Category } from '../lib/content';
import { resolveColor } from '../lib/nippon';

interface Props {
  open: boolean;
  onClose: () => void;
}

interface TreeRow {
  key: string;
  kind: 'category' | 'article';
  name: string;
  to: string;
  hex: string;
  childCount: number;
  selfMatch: boolean;
  count?: number;
  children?: TreeRow[];
}

function buildRows(cat: Category, q: string): TreeRow | null {
  const kids: TreeRow[] = [];
  for (const c of cat.children) {
    const r = buildRows(c, q);
    if (r) kids.push(r);
  }
  if (q) {
    for (const a of articlesOf(cat.id)) {
      const hay = `${a.title} ${a.summary ?? ''} ${a.tags.join(' ')}`.toLowerCase();
      if (hay.includes(q)) {
        kids.push({
          key: `a:${a.slug}`,
          kind: 'article',
          name: a.title,
          to: `/a/${a.slug}`,
          hex: resolveColor('kokikuchinashi'),
          childCount: 0,
          selfMatch: true,
        });
      }
    }
  } else {
    for (const a of articlesOf(cat.id)) {
      kids.push({
        key: `a:${a.slug}`,
        kind: 'article',
        name: a.title,
        to: `/a/${a.slug}`,
        hex: resolveColor('kokikuchinashi'),
        childCount: 0,
        selfMatch: false,
      });
    }
  }
  const selfMatch = !q || cat.name.toLowerCase().includes(q);
  if (!selfMatch && kids.length === 0) return null;
  return {
    key: `c:${cat.id}`,
    kind: 'category',
    name: cat.name,
    to: cat.id === tree.id ? '/' : `/c/${cat.id}`,
    hex: cat.hex,
    childCount: kids.length,
    selfMatch,
    count: cat.articleCount || undefined,
    children: kids,
  };
}

function Row({
  row,
  isKeyOpen,
  onToggle,
  activeId,
  pathKeys,
  searching,
  onNavigate,
}: {
  row: TreeRow;
  isKeyOpen: (key: string) => boolean;
  onToggle: (k: string) => void;
  activeId?: string;
  pathKeys: Set<string>;
  searching: boolean;
  onNavigate: () => void;
}) {
  const active = row.key === activeId;
  const isOpen = isKeyOpen(row.key);
  const cls = [
    'tree__item',
    active ? 'tree__item--active' : '',
    !active && searching && row.selfMatch ? 'tree__item--hit' : '',
    !active && !searching && pathKeys.has(row.key) ? 'tree__item--path' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <li>
      <div className={cls}>
        <button
          className={`tree__chevron ${row.childCount ? (isOpen ? 'tree__chevron--open' : '') : 'tree__chevron--leaf'}`}
          onClick={() => row.childCount && onToggle(row.key)}
          aria-label={isOpen ? '折叠' : '展开'}
          tabIndex={row.childCount ? 0 : -1}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 2.5 8 6l-4 3.5" />
          </svg>
        </button>
        {row.kind === 'article' && <span className="tree__dot" style={{ background: row.hex }} />}
        {row.kind === 'category' && (
          <span className="tree__dot" style={{ background: row.hex, opacity: active ? 1 : 0.75 }} />
        )}
        <Link to={row.to} className="tree__label" title={row.name} onClick={onNavigate}>
          {row.name}
        </Link>
        {row.kind === 'category' && row.count ? (
          <span className="tree__count" title={`${row.count} 篇解读`}>
            {row.count}
          </span>
        ) : null}
      </div>
      {row.children && row.children.length > 0 && isOpen && (
        <ul className="tree__children">
          {row.children.map((c) => (
            <Row
              key={c.key}
              row={c}
              isKeyOpen={isKeyOpen}
              onToggle={onToggle}
              activeId={activeId}
              pathKeys={pathKeys}
              searching={searching}
              onNavigate={onNavigate}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function Drawer({ open, onClose }: Props) {
  const [query, setQuery] = useState('');
  const location = useLocation();
  const [manualOpen, setManualOpen] = useState<Set<string>>(new Set());
  const [manualClosed, setManualClosed] = useState<Set<string>>(new Set());

  const q = query.trim().toLowerCase();
  const rows = useMemo(() => buildRows(tree, q), [q]);

  // 当前路由对应的节点 key 与其祖先链
  const { activeId, pathKeys } = useMemo(() => {
    const m1 = /^\/c\/([^/]+)/.exec(location.pathname);
    const m2 = /^\/a\/([^/]+)/.exec(location.pathname);
    const keys = new Set<string>(['c:root']);
    let id: string | undefined;
    if (m1) {
      id = `c:${m1[1]}`;
      for (const c of ancestry(m1[1])) keys.add(`c:${c.id}`);
    } else if (m2) {
      id = `a:${m2[1]}`;
      const art = articleBySlug.get(m2[1]);
      if (art) for (const c of ancestry(art.parent)) keys.add(`c:${c.id}`);
    } else if (location.pathname === '/') {
      id = 'c:root';
    }
    return { activeId: id, pathKeys: keys };
  }, [location.pathname]);

  // 路由变化时清掉对祖先链的手动折叠，保证当前页在树里可见
  useEffect(() => {
    setManualClosed((prev) => {
      const next = new Set(prev);
      for (const k of pathKeys) next.delete(k);
      return next;
    });
  }, [pathKeys]);

  const baseOpen = useMemo(() => {
    const s = new Set<string>(['c:root']);
    for (const c of tree.children) s.add(`c:${c.id}`);
    return s;
  }, []);

  const isOpen = (key: string): boolean => {
    if (q) return true;
    if (manualClosed.has(key)) return false;
    return baseOpen.has(key) || pathKeys.has(key) || manualOpen.has(key);
  };

  const toggle = (key: string) => {
    if (isOpen(key)) {
      setManualOpen((p) => {
        const n = new Set(p);
        n.delete(key);
        return n;
      });
      setManualClosed((p) => new Set(p).add(key));
    } else {
      setManualClosed((p) => {
        const n = new Set(p);
        n.delete(key);
        return n;
      });
      setManualOpen((p) => new Set(p).add(key));
    }
  };

  return (
    <aside className={`drawer ${open ? '' : 'drawer--closed'}`} aria-label="目录">
      <div className="drawer__head">
        <h2 className="drawer__title">目录</h2>
        <div className="search">
          <svg className="search__icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <circle cx="7" cy="7" r="4.5" />
            <path d="m10.5 10.5 3 3" />
          </svg>
          <input
            type="search"
            placeholder="搜索知识点 / 分类"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          />
          {query && (
            <button className="search__clear" onClick={() => setQuery('')} aria-label="清空搜索">
              ×
            </button>
          )}
        </div>
      </div>
      <div className="drawer__tree">
        {rows ? (
          <ul className="tree">
            <Row
              row={rows}
              isKeyOpen={isOpen}
              onToggle={toggle}
              activeId={activeId}
              pathKeys={pathKeys}
              searching={!!q}
              onNavigate={onClose}
            />
          </ul>
        ) : (
          <div className="drawer__empty">没有匹配「{query}」的节点。</div>
        )}
      </div>
    </aside>
  );
}
