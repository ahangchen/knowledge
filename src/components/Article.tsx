import { useMemo, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeRaw from 'rehype-raw';
import rehypeKatex from 'rehype-katex';
import Chart, { type ChartSpec } from './Chart';
import { vizRegistry } from '../viz/registry';

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

function nodeText(node: any): string {
  if (!node) return '';
  if (node.type === 'text') return node.value;
  return (node.children ?? []).map(nodeText).join('');
}

function slugify(s: string, used: Set<string>): string {
  let base = s
    .trim()
    .toLowerCase()
    .replace(/[\s·:：,，。.、（）()【】\[\]"'“”‘’]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (!base) base = 'section';
  let id = base;
  let i = 2;
  while (used.has(id)) id = `${base}-${i++}`;
  used.add(id);
  return id;
}

/** 从 Markdown 正文里抽 h2/h3 生成目录 */
export function extractToc(body: string): TocItem[] {
  const used = new Set<string>();
  const out: TocItem[] = [];
  let inFence = false;
  for (const line of body.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = /^(##|###)\s+(.+?)\s*$/.exec(line);
    if (m) {
      const text = m[2].replace(/[*_`]/g, '');
      out.push({ id: slugify(text, used), text, level: m[1] === '##' ? 2 : 3 });
    }
  }
  return out;
}

function ChartBlock({ code }: { code: string }) {
  try {
    const spec = JSON.parse(code) as ChartSpec;
    return <Chart spec={spec} />;
  } catch (e) {
    return (
      <pre className="chart-error">
        <code>chart JSON 解析失败：{(e as Error).message}
{'\n'}
{code}</code>
      </pre>
    );
  }
}

export default function Article({ body, images }: { body: string; images: Record<string, string> }) {
  const usedIds = useMemo(() => new Set<string>(), []);

  const components = useMemo<Components>(
    () => ({
      h2: ({ node, children }) => <h2 id={slugify(nodeText(node), usedIds)}>{children}</h2>,
      h3: ({ node, children }) => <h3 id={slugify(nodeText(node), usedIds)}>{children}</h3>,
      h4: ({ node, children }) => <h4 id={slugify(nodeText(node), usedIds)}>{children}</h4>,
      a: ({ href, children }) =>
        href && /^https?:\/\//.test(href) ? (
          <a href={href} target="_blank" rel="noreferrer noopener">
            {children}
          </a>
        ) : (
          <a href={href}>{children}</a>
        ),
      p: ({ node, children }) => {
        const onlyImages = node && node.children.length > 0 && node.children.every((c: any) => c.tagName === 'img');
        return onlyImages ? <>{children}</> : <p>{children}</p>;
      },
      img: ({ src, alt }) => {
        const s = String(src ?? '');
        const file = s.startsWith('./images/') ? s.slice('./images/'.length) : s;
        const url = images[file] ?? s;
        return (
          <figure>
            <img src={url} alt={alt ?? ''} loading="lazy" />
            {alt ? <figcaption>{alt}</figcaption> : null}
          </figure>
        );
      },
      pre: ({ children }) => {
        const child = Array.isArray(children) ? children[0] : children;
        const props = (child as any)?.props;
        const cls: string = props?.className ?? '';
        const code: string = props?.children ?? '';
        if (/language-chart/.test(cls)) return <ChartBlock code={String(code).replace(/\n$/, '')} />;
        return <pre>{children}</pre>;
      },
      div: ({ node, children, ...rest }) => {
        const name = (rest as any).dataViz ?? (rest as any)['data-viz'];
        if (name && vizRegistry[name]) {
          const Viz = vizRegistry[name];
          return <Viz />;
        }
        return <div {...(rest as any)}>{children}</div>;
      },
      span: ({ node, children, ...rest }) => {
        const tier = (rest as any).dataFact ?? (rest as any)['data-fact'];
        if (tier) return <span className={`fact fact--${tier}`} title={FACT_TITLES[tier] ?? tier}>{children}</span>;
        return <span {...(rest as any)}>{children}</span>;
      },
      table: ({ children }) => (
        <div className="table-wrap">
          <table>{children}</table>
        </div>
      ),
      blockquote: ({ children }) => <blockquote>{children}</blockquote>,
    }),
    [images, usedIds],
  );

  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeRaw, [rehypeKatex, { throwOnError: false, strict: false, trust: false }]]}
        components={components}
      >
        {body}
      </ReactMarkdown>
    </div>
  );
}

const FACT_TITLES: Record<string, string> = {
  paper: '论文原文明确声称的内容',
  prior: '相关文献中的已有结论',
  infer: '基于证据的合理推断',
  guess: '尚不确定的猜测',
};

export function FactLegend(): ReactNode {
  return (
    <div className="fact-legend">
      <span>
        <i className="k-paper" />
        论文声称
      </span>
      <span>
        <i className="k-prior" />
        文献已有结论
      </span>
      <span>
        <i className="k-infer" />
        基于证据的推断
      </span>
      <span>
        <i className="k-guess" />
        不确定的猜测
      </span>
    </div>
  );
}
