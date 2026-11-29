# 可视化规范

## 1. `chart` 代码块

在 Markdown 里写一个语言为 `chart` 的代码块，内容是 JSON，站点会渲染成带坐标轴的 SVG。

```markdown
```chart
{ "type": "line", "title": "...", "x": {...}, "y": {...}, "series": [...], "marks": [...] }
```
```

### 通用字段

| 字段 | 说明 |
|---|---|
| `type` | `line` / `bars` / `scatter` / `flow` |
| `title` | 图标题（显示在图上方） |
| `caption` | 图注（显示在图下方）。用论文数据画图时写明 Table/Figure 编号；趋势示意写明「示意」 |
| `width` / `height` | 默认 680 × 320 |
| `x` / `y` | `{ "label": "轴名", "domain": [min, max], "ticks": [...] }`，`domain`、`ticks` 可省略自动推断 |
| `legend` | 多于一条 series 时默认显示图例，可设 `false` 关闭 |

### series（line / bars / scatter）

```json
{ "name": "Ours", "points": [[256, 27.52], [512, 26.33]], "color": "kokikuchinashi", "dashed": false, "smooth": false, "labels": true }
```

- `points` 的第一个元素可以是数字（线性轴）或字符串（类目轴，同一张图里只能用一种）。
- `color` 用调色板键名或 `#hex`；不填则按默认顺序取色（rikancha → kokikuchinashi → tokiwa → yamabuki → midori → kurenai → moegi → kohaku → yanagizome）。可用键名：常磐 `tokiwa`、緑 `midori`、若竹 `wakatake`、萌黄 `moegi`、柳染 `yanagizome`、千歳緑 `chitosemidori`、白緑 `byakuroku`、山吹 `yamabuki`、琥珀 `kohaku`、紅 `kurenai`。**不要用蓝色 / 青色 / 紫色系**（瑠璃、浅葱、藤、群青等已从调色板移除）。
- `bars` 在类目轴下多条 series 自动分组；`labels: true` 或柱子 ≤ 8 根时自动标数值。

### marks（标注）

```json
{ "type": "vline", "x": 0.55, "label": "默认 τ" }
{ "type": "hline", "y": 27.5, "label": "SurfSplat" }
{ "type": "point", "x": 0.55, "y": 26.4, "label": "Ours-B", "color": "rikancha" }
{ "type": "text", "x": 1.0, "y": 20, "label": "HRRC 崩塌区" }
{ "type": "rect", "x": 0.3, "x2": 0.9, "color": "kokikuchinashi" }
```

### flow（Pipeline / 流程图）

```json
{
  "type": "flow",
  "title": "CompactSplat Pipeline",
  "nodes": [
    { "id": "in", "label": "输入", "sub": "2 张 256² 图 + 位姿", "col": 0 },
    { "id": "enc", "label": "双路编码器", "sub": "多视角 + 单目", "col": 1, "color": "rikancha" },
    { "id": "gs", "label": "高斯集合", "sub": "约 36k / 视角", "col": 2 }
  ],
  "edges": [["in", "enc"], ["enc", "gs"]],
  "caption": "按论文 Figure 2 重绘"
}
```

- 节点可用 `col` 指定所在列；没写 `col` 的按 `edges` 最长路径自动分层，同列纵向排列。
- **列数不超过 5**。节点宽 150、列间距 34，画布宽度随列数变化；再多列会被压到看不清。阶段多时拆成两张图或挪到正文。
- `label` 控制在 9 个汉字以内，`sub` 控制在 12 个汉字或 22 个拉丁字符以内，超出会自动换行并撑高节点；一个节点只讲一件事。
- `color` 填调色板键名时用该色的 16% 淡色底 + 同色描边，文字保持墨色；不填则用纸色底。只给论文新增的模块上色，沿用的模块不上色，读者一眼能看出贡献在哪。
- 边只连相邻列，避免长距离连线穿过别的节点。

## 2. 交互式组件（`data-viz`）

需要滑块、开关、动画时，在 `src/viz/` 新建组件，并在 `src/viz/registry.tsx` 注册：

```tsx
import MyDemo from './MyDemo';
export const vizRegistry = { quadtree: QuadtreeDemo, myDemo: MyDemo };
```

正文引用：

```html
<div data-viz="myDemo"></div>
```

组件约定：

- 外层用 `<figure className="viz">`，标题 `.viz__title`，控制区 `.viz__controls`，统计 `.viz__stats` / `.viz__stat`，图注 `.viz__caption`。
- 画图用 Canvas 2D 或 SVG；配色用 CSS 变量（`--primary`、`--highlight`、`--text-2`、`--muted`），强调色用常磐 `#1B813E`。
- 底图要先于标注成立：合成图像用接近 0–255 的完整亮度范围、alpha = 255，关键区域直接在画布上打半透明底的文字标签。
- 覆盖层（合并块底色、网格、足迹）不能遮住底图：填充透明度 ≤ 0.1，足迹 / 高亮默认关闭且只画轮廓不填充。
- 亮度计算结果缓存成 `Float32Array`，不要在每个叶子块的递归里重复算。
- 所有数据本地计算，不依赖网络；用确定性伪随机，保证每次渲染一致。

## 3. 论文原图

- `![Figure 2：方法总览（来自论文原文）](./images/pipeline.jpg)`，站点会渲染成带图注的 figure。
- 一张图讲一件事，图下面紧跟一两句"看哪里、说明什么"。

## 4. 事实分级标记

```html
<span data-fact="paper">论文明确写的结论</span>
<span data-fact="prior">文献里已有的结论</span>
<span data-fact="infer">基于证据的推断</span>
<span data-fact="guess">还不确定的猜测</span>
```

渲染为不同样式的下划线：paper 实线橙、prior 实线绿（常磐）、infer 点线、guess 灰点线。
