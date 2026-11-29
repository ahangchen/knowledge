# 站点约定

## 目录

```
knowledge/
  content/
    tree.json                  # 分类树（根 + 一级领域 + 中间分类）
    articles/<slug>/index.md   # 文章（frontmatter + Markdown）
    articles/<slug>/images/    # 图片（jpg，单张 ≤ 300KB）
  src/
    lib/content.ts             # 构建期加载所有文章与树，生成图谱数据
    components/                # GraphView（首页知识树）Drawer（目录抽屉）Article（Markdown）Chart（图表）
    viz/registry.tsx           # 交互式可视化注册表
    pages/                     # Home / CategoryPage / ArticlePage
    styles/global.css          # 主题（日本传统色）
  package.json                 # dev / build / typecheck
```

## frontmatter 字段

| 字段 | 必填 | 说明 |
|---|---|---|
| `title` | 是 | 标题，推荐「方法名：一句话说清楚」 |
| `slug` | 是 | 与目录名一致 |
| `parent` | 是 | 所属分类 id，必须是 `tree.json` 里的节点 |
| `link` | 建议 | 论文链接 |
| `venue` | 否 | 会议/期刊 + 年份 |
| `date` | 是 | `YYYY-MM-DD`，用于列表排序 |
| `authors` | 否 | 作者 |
| `tags` | 是 | `[a, b]` 形式 |
| `summary` | 是 | 两到三句摘要，显示在卡片、图谱 tooltip |

frontmatter 只支持 `key: value` 与 `[a, b]` 数组，值可以带引号。

## tree.json

```json
{
  "root": {
    "id": "root",
    "name": "知识树",
    "children": [
      { "id": "slam", "name": "SLAM", "color": "midori", "leaf": "green", "children": [
        { "id": "feedforward-3dgs", "name": "前馈式三维重建与高斯泼溅", "description": "...", "children": [] }
      ]}
    ]
  }
}
```

- 一级节点的 `color` 用调色板键名，用在抽屉和分类页上，只有绿色系和橙色系：VLX 常磐 `tokiwa`、视频生成与世界模型 白緑 `byakuroku`、SLAM 緑 `midori`、嵌入式 若竹 `wakatake`（绿色系）；Web前端 萱草 `kanzo`、Web后端 代赭 `taisya`、多模态传感器算法 琥珀 `kohaku`（橙色系）。新增分类从这两个色系里取，不要引入其他颜色。
- 一级节点的 `leaf` 是首页知识树里这个领域叶子的颜色：`green`（若竹）/ `orange`（萱草）/ `red`（赤紅），子分类和文章往下继承。目前 VLX、视频生成与世界模型、SLAM、嵌入式是 `green`，Web前端、Web后端是 `orange`，多模态传感器算法是 `red`。
- 首页知识树是全站唯一用褐色的地方：树干、一级与中间分类节点用鳶 `#724832` / 雀茶 `#8F5A3C`，连线也是树枝色；文章是叶子（绿色画成叶子，橙色 / 红色画成小花）；还没有文章的分类，枝头用所属领域的叶子色点一个「芽」。
- 分类色作为文字颜色时用 `cat.ink`（`deepAccent()` 会在分类色太浅时换成同色系的深色），不要直接用 `cat.hex`。
- 新增中间分类后，不需要改任何代码，构建期自动并入图谱与抽屉。

## Markdown 支持范围

- GFM（表格、任务列表、脚注式删除线）
- 数学：`$...$` 与 `$$...$$`（KaTeX 渲染）
- 原生 HTML：`<span data-fact>`、`<div data-viz>`、`<div class="fact-legend">` 等
- ` ```chart ` JSON 块；其他代码块原样显示
- 图片 `![图注](./images/xxx.jpg)`

## 构建与验证

```bash
cd /home/ubuntu/coding/knowledge
pnpm typecheck        # tsc --noEmit
pnpm build            # 产出 dist/
pnpm dev              # http://localhost:5173
```

验证清单：首页知识树出现新叶子（挂在所属分类上方，颜色跟随领域的 `leaf`）；`/a/<slug>` 公式、图片、chart 正常；左侧抽屉里新文章出现在正确分类下；移动端宽度下抽屉可收起；`node scripts/audit.mjs` 必须输出「全部通过」（无文字出框 / 重叠、无绿色橙色之外的色系（首页叶子的红色除外）、无节点被图例遮挡、无 JS 报错），再逐张截图确认 flow 文字不出框、交互演示底图可辨认。

## Git

```bash
git -C /home/ubuntu/coding/knowledge add -A
git -C /home/ubuntu/coding/knowledge -c user.name=ahangchen -c user.email=cweihang@foxmail.com commit -m "knowledge: add <slug>"
```
