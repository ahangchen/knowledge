import { Link, useParams } from 'react-router-dom';

export default function NotFound() {
  const { categoryId } = useParams();
  return (
    <div className="page">
      <div className="page-head">
        <h1>没有找到这个节点</h1>
        <p className="page-head__desc">
          {categoryId ? `分类「${categoryId}」不在 content/tree.json 里。` : '这个地址对应的页面不存在。'}
        </p>
      </div>
      <Link className="btn btn--solid" to="/">
        回到知识图谱
      </Link>
    </div>
  );
}
