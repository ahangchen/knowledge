import { Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import Layout from './components/Layout';
import Home from './pages/Home';
import CategoryPage from './pages/CategoryPage';
import ArticlePage from './pages/ArticlePage';
import NotFound from './pages/NotFound';

export default function App() {
  const location = useLocation();
  useEffect(() => {
    // 切换页面时回到顶部；带锚点时交给浏览器处理
    if (!location.hash) document.querySelector('.main')?.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="app">
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/c/:categoryId" element={<CategoryPage />} />
          <Route path="/a/:slug" element={<ArticlePage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Layout>
    </div>
  );
}
