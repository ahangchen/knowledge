# 知识树（knowledge）

个人知识树网站。首页是一棵自下而上生长的**知识树**：根节点「知识树」在底部，是树干；一级领域和分类往上是树枝；每篇知识点解读是一片叶子，叶子有绿 / 橙 / 红三色，像树上开花。左侧是目录树抽屉，点击任意节点跳转到对应页面。浅色主题，颜色克制：文章与分类只用**绿色系**和**橙色系**两个色系（取自 [nipponcolors.com](http://nipponcolors.com/)），外加纸色 / 灰色中性色；首页知识树是唯一的例外，树干 / 树枝用褐色（鳶 `#724832`、雀茶 `#8F5A3C`），红叶用赤紅 `#CB4042`。主题色 kokikuchinashi（深支子）`#FB9966` 属于橙色系；高亮色 rikancha（璃寛茶）`#616138` 只用于文字高亮。绿色系：常磐 `#1B813E`、緑 `#227D51`、若竹 `#5DAC81`、白緑 `#A8D8B9`；橙色系：代赭 `#A36336`、琥珀 `#CA7A2C`、萱草 `#FC9F4D`、薄柿 `#ECB88A`。

## 技术栈

Vite 8 · React 19 · TypeScript · d3-zoom（知识树缩放 / 平移）· react-router · react-markdown + KaTeX（文章与公式）

## 运行

```bash
cd /home/ubuntu/coding/knowledge
pnpm install
pnpm dev        # http://localhost:5173
pnpm build      # 类型检查 + 产出 dist/
pnpm preview    # 预览 dist/
```

## 目录

```
content/
  tree.json                  分类树：根 + 一级领域（VLX / 视频生成与世界模型 / SLAM / Web前端 / Web后端 / 嵌入式 / 多模态传感器算法）+ 中间分类
  articles/<slug>/index.md   文章：frontmatter + Markdown
  articles/<slug>/images/    图片
src/
  components/GraphView.tsx   首页知识树（自下而上的树形布局，可缩放 / 平移 / 悬停高亮枝叶路径）
  components/Drawer.tsx      左侧目录抽屉（可搜索）
  components/Article.tsx     Markdown 渲染（KaTeX、chart 块、data-viz、事实分级标记）
  components/Chart.tsx       chart 块渲染器（line / bars / scatter / flow）
  viz/                       交互式可视化组件与注册表
  lib/content.ts             构建期加载全部内容并生成图谱数据
docs/
  chart-spec.md              可视化规范
  site-conventions.md        frontmatter / tree.json / 构建验证约定
  article-template.md        文章模板（七问结构）
scripts/new_article.sh       新建文章骨架
scripts/audit.mjs           无头浏览器自动审计：文字出框 / 重叠 / 节点被遮挡 / 绿橙之外的色系（首页叶子的红色除外）/ JS 报错（node scripts/audit.mjs / /a/<slug>）
scripts/shot.mjs            无头浏览器截图（node scripts/shot.mjs /a/<slug> /tmp/x.png --full）
```

## 交付前自检

```bash
pnpm build && node scripts/audit.mjs / /a/<slug> /c/<分类>   # 必须输出「全部通过」
node scripts/shot.mjs / /tmp/home.png --wait 2500           # 首页知识树（等字体加载后的自动适配）
node scripts/shot.mjs /a/<slug> /tmp/a.png --full             # 整页截图
node scripts/shot.mjs /a/<slug> x --each-viz /tmp/viz        # 每个 figure.viz 单独截一张
```

首次需要装浏览器（国内走镜像）：

```bash
PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright pnpm exec playwright install chromium-headless-shell
```

## 发布

- **本机 nginx**（`/var/www/knowledge`，80 端口）：`scripts/deploy.sh`，构建后原子替换并 reload。
- **GitHub Pages**（https://ahangchen.github.io/knowledge/）：push 到 `main` 自动触发 `.github/workflows/pages.yml`。构建用 `pnpm build:pages`（资源带 `/knowledge/` 前缀，路由 `basename` 取自 `import.meta.env.BASE_URL`）；深链接靠 `public/404.html` 记下路径再跳回首页恢复。本地开发和 nginx 用普通的 `pnpm build`，两者互不影响。

## 新增一篇解读

1. `scripts/new_article.sh <slug> <parent-category-id> "标题"`（或在 `content/articles/` 下手动建目录）。
2. 写 `index.md`：frontmatter 的 `parent` 必须是 `tree.json` 里已有的分类 id；需要新分类时先改 `tree.json`。
3. 图片放 `images/`，正文用 `![图注](./images/xxx.jpg)`。
4. 可视化用 ` ```chart ` JSON 块，或 `<div data-viz="name"></div>` 引用 `src/viz/registry.tsx` 里注册的交互组件。规范见 `docs/chart-spec.md`。
5. `pnpm build` 通过后提交。

日常由 OpenClaw 的 `knowledge-tree-paper-review` skill 自动完成以上步骤：发一个论文链接，它会以审稿人视角按七个问题写好解读并挂到对应的分类下。
