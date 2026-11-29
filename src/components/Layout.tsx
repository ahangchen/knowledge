import { useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Drawer from './Drawer';
import { ancestry, articleBySlug, tree } from '../lib/content';

interface Crumb {
  name: string;
  to?: string;
}

function useCrumbs(): Crumb[] {
  const location = useLocation();
  const c = useParams<{ categoryId: string }>();
  const a = useParams<{ slug: string }>();
  const crumbs: Crumb[] = [{ name: tree.name, to: '/' }];
  if (location.pathname.startsWith('/c/') && c.categoryId) {
    for (const cat of ancestry(c.categoryId).filter((x) => x.id !== tree.id)) {
      crumbs.push({ name: cat.name, to: `/c/${cat.id}` });
    }
    const last = crumbs[crumbs.length - 1];
    if (last) last.to = undefined;
  } else if (location.pathname.startsWith('/a/') && a.slug) {
    const art = articleBySlug.get(a.slug);
    if (art) {
      for (const cat of ancestry(art.parent).filter((x) => x.id !== tree.id)) {
        crumbs.push({ name: cat.name, to: `/c/${cat.id}` });
      }
      crumbs.push({ name: art.title });
    }
  } else if (location.pathname === '/') {
    return [{ name: tree.name }];
  }
  return crumbs;
}

export default function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(() => window.innerWidth > 900);
  const crumbs = useCrumbs();

  return (
    <>
      <header className="header">
        <button
          className="header__icon"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? '收起目录' : '展开目录'}
          title={open ? '收起目录' : '展开目录'}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M3 5h14M3 10h14M3 15h14" />
          </svg>
        </button>
        <Link to="/" className="brand">
          <span className="brand__name">{tree.name}</span>
          <span className="brand__sub">Knowledge Tree</span>
        </Link>
        <nav className="crumbs" aria-label="面包屑">
          {crumbs.map((crumb, i) => (
            <span key={i} style={{ display: 'contents' }}>
              {i > 0 && <span className="crumbs__sep">/</span>}
              {crumb.to ? <Link to={crumb.to}>{crumb.name}</Link> : <span className="crumbs__current">{crumb.name}</span>}
            </span>
          ))}
        </nav>
        <div className="header__right">
          <Link to="/" className="btn" title="回到知识图谱">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
              <circle cx="8" cy="3" r="2" />
              <circle cx="3" cy="13" r="2" />
              <circle cx="13" cy="13" r="2" />
              <path d="M8 5v3M8 8l-4 3.2M8 8l4 3.2" />
            </svg>
            图谱
          </Link>
        </div>
      </header>
      <div className="body">
        {open && window.innerWidth <= 900 && (
          <div className="backdrop" onClick={() => setOpen(false)} />
        )}
        <Drawer open={open} onClose={() => setOpen(false)} />
        <main className="main">{children}</main>
      </div>
    </>
  );
}
