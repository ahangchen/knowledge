import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Article, { FactLegend, extractToc } from '../components/Article';
import { ancestry, articleBySlug, tree } from '../lib/content';
import { alpha } from '../lib/nippon';
import NotFoundPage from './NotFound';

export default function ArticlePage() {
  const { slug } = useParams();
  const art = slug ? articleBySlug.get(slug) : undefined;
  const toc = useMemo(() => (art ? extractToc(art.body) : []), [art]);
  const [active, setActive] = useState<string | null>(null);

  // 目录滚动高亮
  useEffect(() => {
    if (!toc.length) return;
    const heads = toc
      .map((t) => document.getElementById(t.id))
      .filter((el): el is HTMLElement => !!el);
    if (!heads.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-10% 0px -70% 0px', threshold: 0 },
    );
    heads.forEach((h) => io.observe(h));
    return () => io.disconnect();
  }, [toc]);

  if (!art) return <NotFoundPage />;
  const chain = ancestry(art.parent).filter((c) => c.id !== tree.id);
  const catColor = chain[chain.length - 1]?.hex ?? tree.hex;

  return (
    <div className="page">
      <div className={`article-layout ${toc.length >= 2 ? '' : 'article-layout--no-toc'}`}>
        <div>
          <header className="article-head">
            <div className="page-head__eyebrow" style={{ marginTop: 0, marginBottom: 0 }}>
              <span className="chip" style={{ background: alpha(catColor, 0.12), color: catColor }}>
                {chain.map((c) => c.name).join(' / ')}
              </span>
            </div>
            <h1>{art.title}</h1>
            <div className="article-head__meta">
              {art.date ? <span>{art.date}</span> : null}
              {art.venue ? <span>{art.venue}</span> : null}
              {art.authors ? <span>{art.authors}</span> : null}
              {art.link ? (
                <a href={art.link} target="_blank" rel="noreferrer noopener">
                  原文链接 ↗
                </a>
              ) : null}
              {art.tags.map((t) => (
                <span key={t} className="tag">
                  {t}
                </span>
              ))}
            </div>
            {art.summary ? <p className="summary">{art.summary}</p> : null}
          </header>
          <FactLegend />
          <Article body={art.body} images={art.images} />
          <footer className="article-foot">
            <Link className="btn" to="/">
              ← 回到知识图谱
            </Link>
            {art.parent !== tree.id && (
              <Link className="btn" to={`/c/${art.parent}`}>
                所属分类：{chain[chain.length - 1]?.name}
              </Link>
            )}
            <span>最后更新：{art.date ?? '—'}</span>
          </footer>
        </div>
        {toc.length >= 2 && (
          <nav className="toc" aria-label="目录">
            <div className="toc__title">本文目录</div>
            {toc.map((t) => (
              <a key={t.id} href={`#${t.id}`} className={`lv${t.level} ${active === t.id ? 'active' : ''}`}>
                {t.text}
              </a>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}
