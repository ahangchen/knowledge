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
- `color` 用调色板键名或 `#hex`；不填则按默认顺序取色（rikancha → kokikuchinashi → ruri → asagi → yamabuki → kurenai → fuji → wakatake → kohaku）。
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
    { "id": "in", "label": "输入视角", "sub": "2 × 256²" },
    { "id": "enc", "label": "双路编码器", "color": "rikancha" }
  ],
  "edges": [["in", "enc"]],
  "caption": "按论文 Figure 2 重绘"
}
```

- 节点按 `edges` 的最长路径自动分层（左 → 右），同层纵向排列。
- `color` 填调色板键名时用实心底色 + 白字；不填则用纸色底。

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
- 画图用 Canvas 2D 或 SVG；配色用 CSS 变量（`--primary`、`--highlight`、`--text-2`、`--muted`）。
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

渲染为不同样式的下划线：paper 实线橙、prior 实线蓝、infer 点线、guess 灰点线。
