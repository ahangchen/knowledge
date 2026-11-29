import { Link, useParams } from 'react-router-dom';
import { articlesOf, categories, tree } from '../lib/content';
import { alpha } from '../lib/nippon';
import NotFound from './NotFound';

export default function CategoryPage() {
  const { categoryId } = useParams();
  const cat = categoryId ? categories.get(categoryId) : undefined;
  if (!cat) return <NotFound />;
  const kids = cat.children;
  const arts = articlesOf(cat.id);
  const isRoot = cat.id === tree.id;

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-head__eyebrow">
          <span className="chip" style={{ background: alpha(cat.hex, 0.16), color: cat.ink }}>
            {isRoot ? '根节点' : `分类 · 第 ${cat.depth} 级`}
          </span>
          <span>{cat.articleCount} 篇解读</span>
        </div>
        <h1 style={{ color: isRoot ? undefined : cat.ink }}>{cat.name}</h1>
        {cat.description ? <p className="page-head__desc">{cat.description}</p> : null}
      </div>

      {kids.length > 0 && (
        <>
          <h2 className="section-title">子分类</h2>
          <div className="cards">
            {kids.map((k) => (
              <Link key={k.id} to={`/c/${k.id}`} className="card">
                <div className="card__title">
                  <span style={{ width: 10, height: 10, borderRadius: 5, background: k.hex, flex: '0 0 10px' }} />
                  {k.name}
                </div>
                {k.description ? <p className="card__desc">{k.description}</p> : null}
                <div className="card__meta">
                  <span>{k.children.length} 个子分类</span>
                  <span>{k.articleCount} 篇解读</span>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      <h2 className="section-title">知识点解读</h2>
      {arts.length === 0 ? (
        <div className="empty">这个分类下还没有文章。发一篇论文链接给助手，就可以在这里长出第一片叶子。</div>
      ) : (
        <div className="cards">
          {[...arts].reverse().map((a) => (
            <Link key={a.slug} to={`/a/${a.slug}`} className="card card--article">
              <div className="card__title">{a.title}</div>
              {a.summary ? <p className="card__desc">{a.summary}</p> : null}
              <div className="card__meta">
                {a.date ? <span>{a.date}</span> : null}
                {a.venue ? <span>{a.venue}</span> : null}
                {a.tags.slice(0, 3).map((t) => (
                  <span key={t} className="tag">
                    {t}
                  </span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
