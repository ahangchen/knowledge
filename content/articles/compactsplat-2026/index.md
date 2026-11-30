---
title: "CompactSplat：用纹理感知四叉树重新分配前馈 3DGS 的高斯基元"
slug: compactsplat-2026
parent: feedforward-3dgs
link: https://arxiv.org/abs/2610.13177
venue: NeurIPS 2026
date: 2026-11-29
authors: Bing He, Jingnan Gao, Yunuo Chen, Zhengxue Cheng, Rong Xie, Li Song, Wenjun Zhang（上海交通大学 Shanghai Jiao Tong University）
tags: [3DGS, 前馈重建, 稀疏视角, 四叉树, 2DGS, HRRC]
summary: "前馈 3DGS 普遍给每个像素分配一个或多个高斯，平坦墙面也要塞进成千上万个基元。CompactSplat 用输入图上的四叉树切分决定高斯放哪里、放多大：纹理复杂的地方密，平坦的地方用放大的单个高斯铺满。在 RealEstate10K 上它用 72.6k 个高斯（SurfSplat 的 55%）拿到 27.52 dB，1024² 高分辨率渲染 PSNR 25.24，比 SurfSplat 高 0.34 dB。"
---

## 论文信息

- **论文地址**：<https://arxiv.org/abs/2610.13177>（NeurIPS 2026，[OpenReview](https://openreview.net/forum?id=3sn6PeO6Ch)）
- **代码地址**：[GitHub · hebing-sjtu/CompactSplat](https://github.com/hebing-sjtu/CompactSplat)（官方仓库，预训练权重在 [Hugging Face](https://huggingface.co/binghe-sjtu/compactsplat)）
- **项目主页**：[hebing-sjtu.github.io/CompactSplat-website](https://hebing-sjtu.github.io/CompactSplat-website/)
- **作者与机构**：Bing He、Jingnan Gao、Yunuo Chen、Zhengxue Cheng、Rong Xie、Li Song、Wenjun Zhang，七位作者全部来自上海交通大学（Shanghai Jiao Tong University），一作 Bing He 的邮箱是 sjtu.edu.cn 校内邮箱。<span data-fact="infer">从作者构成看，这是一篇一作主导的工作：Bing He 的 GitHub 主页显示他此前发表过 SurfSplat（ICLR 2026）与 H3D-DGS（NeurIPS 2025），官方仓库自述本文沿用 SurfSplat 的前馈重建骨干与平面先验，后面几位老师（Zhengxue Cheng、Rong Xie、Li Song、Wenjun Zhang）属于上海交大图像通信与网络工程研究所，长期做视频编码与三维视觉。</span>上海交通大学是国内 3D 视觉与视频编码研究的重要单位，这篇论文是该校在前馈 3DGS 方向上的系列工作之一。

> **审稿人速览**：这篇论文的真正贡献是把「每个像素一个高斯」的刚性分配换成了「每个四叉树叶子一个高斯」，高斯数量减半而 256² 指标不掉，高分辨率渲染一致性还小涨。最大的疑点是全文没有一个组件消融，也没有和「均匀合并像素」的对照，所以内容自适应到底比单纯少放几个高斯好多少，论文没有回答。

## 1. Research Problem

论文要解决的问题是：从稀疏视角（典型设置是两张图）一次前向恢复一个 3D 场景，要求几何准、纹理细，而且不做逐场景优化。

先说这个方向怎么走到今天。<span data-fact="prior">3D Gaussian Splatting（3DGS）用一组带颜色、透明度、尺度和朝向的各向异性高斯来表示场景，通过可微光栅化渲染，画质和速度都很好，但它需要密集视角、COLMAP 点云初始化和每个场景几十分钟的优化。</span>为了让它变成一个「模型」而不是「优化过程」，<span data-fact="prior">一批前馈（feedforward / generalizable）方法在 RealEstate10K 这类数据上训练网络，输入两三张带相机位姿的图，一次前向直接吐出高斯参数，秒级完成重建。</span>pixelSplat、MVSplat、DepthSplat 都是这个路线。

CompactSplat 盯上的是这些前馈方法在「基元分配」上的两个毛病。

第一个毛病是冗余。<span data-fact="paper">现有方法几乎都是像素对齐的：每个像素预测一个高斯（MVSplat、DepthSplat、SurfSplat），或者几个高斯（pixelSplat 三个，HiSplat 1.75 个）。</span>输入是两张 256×256 的图，单视角就是 65 536 个高斯，两视角 131k。可是一张室内图里大部分面积是墙、地板、天花板，这些区域用一个放大几十倍的高斯就能铺满，根本没有必要每个像素放一个。<span data-fact="infer">冗余直接推高存储和渲染开销，对把重建结果喂给下游任务（机器人、VR）的场景尤其不友好。</span>

第二个毛病更隐蔽，也更有意思。像素对齐的高斯在训练分辨率下工作得很好，可一旦用更高的分辨率渲染，也就是把相机成像平面细分、每个高斯只覆盖更少的像素时，高斯之间就会出现没被填满的缝隙。<span data-fact="paper">论文用 SurfSplat 提出的 High-Resolution Rendering Consistency（HRRC）指标来量化这件事：同一场景分别在 2 倍和 4 倍分辨率下渲染，再算 PSNR、SSIM、LPIPS。</span>Table 1 里 MVSplat 从 256² 的 26.36 dB 掉到 1024² 的 17.97 dB，DepthSplat 从 27.50 掉到 16.39。<span data-fact="paper">论文对现象的描述是：高分辨率下基元太稀，RGB 里出现黑洞一样的空洞，深度图里出现假的近场碎片。</span>

所以论文的问题可以压成一句话：能不能让高斯的数量和位置跟着场景内容走，平坦的地方少而大，复杂的地方多而小，同时顺便解决高分辨率渲染的空洞问题。解决它的价值很直接：同样画质下一半的基元数，以及一个不需要重训练就能在推理时调节「画质 / 体积」的旋钮。

```chart
{
  "type": "bars",
  "title": "两视角 256² 输入下的高斯总数（RealEstate10K，越少越省）",
  "x": { "label": "方法" },
  "y": { "label": "高斯数量（千）", "domain": [0, 420] },
  "series": [
    {
      "name": "GS Num",
      "color": "kokikuchinashi",
      "points": [["pixelSplat", 393.2], ["HiSplat", 229.4], ["SurfSplat 等", 131.1], ["CompactSplat", 72.6]]
    }
  ],
  "legend": false,
  "caption": "数据来自论文 Table 1 的 GS Num 与 GPP 两列。pixelSplat 每像素 3 个高斯，HiSplat 1.75 个，MVSplat / DepthSplat / SurfSplat 各 1 个，CompactSplat 0.554 个。131.1k = 2 × 256²，72.6k = 2 × 0.554 × 256²，说明论文统计的是两个输入视角的高斯总和。"
}
```

## 2. Prior Work

沿着「怎么放高斯」这条线，已有工作可以分成三代。

**第一代，像素对齐、数量固定。**<span data-fact="paper">Splatter Image 开创了把 2D 图像直接翻译成高斯参数图的做法；pixelSplat 引入对极几何约束；MVSplat 和 DepthSplat 分别用代价体和跨任务深度交互来增强几何先验；HiSplat 在多个层级上预测高斯。</span>它们的共同点是高斯数量由输入分辨率决定，和场景内容无关。所以墙面和百叶窗拿到一样多的基元。

**第二代，改渲染、不改分配。**<span data-fact="paper">SurfSplat 把 3DGS 换成 2D Gaussian Splatting（2DGS），引入表面连续性先验（Surface Continuity Prior，SCP）和强制 alpha 混合（Forced Alpha Blending，FAB），让高斯更像贴合表面的薄片，同时提出了 HRRC 指标。</span>它在 1024² 下还有 24.90 dB，远好于 MVSplat 的 17.97。但 SurfSplat 依然是每像素一个高斯，131k 一个不少。<span data-fact="infer">CompactSplat 的编码器和渲染后处理全部沿用 SurfSplat，所以它在高分辨率上的大部分优势，其实是继承来的。</span>

**第三代，开始摆脱像素对齐，但思路不同。**<span data-fact="paper">TokenGS 用可学习的 query 把高斯数量和图像分辨率解耦；C3G 从无位姿多视角图里预测一组很紧凑的高斯（约 2k 个）；VolSplat 先把特征提升到体素再解码高斯；Off The Grid 在子像素位置检测基元，用图像熵调整 patch 密度。</span>这些方法说明了社区已经意识到像素对齐的局限。CompactSplat 和它们最大的区别是分配逻辑完全在图像空间里显式完成（一棵四叉树），没有任何可学习的 query 或者体素，因此推理时改一个阈值就能改变高斯数量，不需要重跑网络的其他部分。

还有一条相邻的线是对逐场景优化好的 3DGS 做压缩，<span data-fact="paper">比如 LightGaussian、Eagles 这类工作通过剪枝、量化、哈希编码减小体积。</span>它们作用在已经优化完的场景上，而 CompactSplat 处理的是前馈预测阶段的分配，两者不冲突。

## 3. Core Intuition

核心想法朴素到有点反常识：一张图哪里需要更多高斯，图自己会说。

几何复杂的地方几乎一定伴随纹理剧烈变化。深度不连续、遮挡边界、结构边缘在图像上表现为高频的亮度起伏。反过来不成立，一张贴满海报的平墙纹理很复杂但几何很简单。论文的论证是：<span data-fact="paper">用纹理复杂度作为切分依据，是一个保守的上界，它保证所有几何复杂区域都能拿到密集基元，代价是在「纹理复杂的平面」上多花一些基元。</span>

于是做法就很自然了：在输入图上做四叉树切分，一个块内部亮度跨度超过阈值 τ 就继续四等分，否则停。每个叶子块对应一个高斯，高斯的尺度和块的大小绑定。平坦区域早停，叶子大，高斯少而大；复杂区域切到底，叶子小，高斯多而小。

拖动下面这个演示里的 τ，看块怎么合并与分裂。注意 τ 拉到 0 时所有块都分裂到像素级，这时它退化成逐像素预测；τ 稍微抬一点，墙面和地板上就只剩几个大块，而百叶窗和盆栽依然被切得很细。

<div data-viz="quadtree"></div>

这个切分还顺带解决了引言里的第二个问题。高分辨率渲染出现空洞，是因为每个高斯只覆盖一个像素的面积，放大渲染平面后覆盖不到。<span data-fact="paper">CompactSplat 用一个高斯铺满一个 16×16 的块，这个高斯的尺度自然比像素级高斯大十几倍，放大到 4 倍分辨率后仍然能把表面填满。</span>所以「更少的基元」和「更 watertight 的几何」在这里是同一件事的两面。

## 4. Method

### 4.1 整体 Pipeline

```chart
{
  "type": "flow",
  "title": "CompactSplat Pipeline（按论文 Figure 2 与附录 A.2 重绘）",
    "nodes": [
    { "id": "in", "label": "输入", "sub": "2 张 256² 图 + 位姿", "col": 0 },
    { "id": "mv", "label": "多视角分支", "sub": "Swin ×6 → 代价体", "col": 1 },
    { "id": "sv", "label": "单视角分支", "sub": "Depth Anything V2", "col": 1 },
    { "id": "tap", "label": "TAP 纹理感知切分", "sub": "叶子 = (μ_k, b_k, l_k)", "col": 1, "color": "kokikuchinashi" },
    { "id": "unet", "label": "U-Net 深度估计", "sub": "深度 softmax 期望 + 细化", "col": 2 },
    { "id": "attr", "label": "DPT 属性头", "sub": "A_base：α / 旋转 / SH / Δs", "col": 3 },
    { "id": "pyr", "label": "属性尺度空间", "sub": "A₀ … A_{L−1} 逐级低通", "col": 3, "color": "kokikuchinashi" },
    { "id": "hps", "label": "HPS 金字塔采样", "sub": "按叶子尺度采样，s_k = Δs_k ⊙ b_k", "col": 4, "color": "kokikuchinashi" }
  ],
  "edges": [
    ["in", "mv"], ["in", "sv"], ["in", "tap"],
    ["mv", "unet"], ["sv", "unet"], ["unet", "attr"],
    ["attr", "pyr"], ["pyr", "hps"], ["tap", "hps"], ["unet", "hps"]
  ],
  "caption": "前三列（编码器 → 深度 → 属性场）沿用 DepthSplat / SurfSplat；论文新增的是带颜色的 TAP 与 HPS。HPS 之后每个视角得到约 36k 个高斯，经 SCP / FAB 处理后用 2DGS 渲染。"
}
```

整个网络可以分成「预测属性」和「决定放哪、放多大」两条路。前一条路照搬 DepthSplat 和 SurfSplat：<span data-fact="paper">双路编码器分别提取多视角一致性和单目几何先验，经过 U-Net 得到深度，再由一个 DPT 头输出全分辨率的属性场。</span>后一条路是这篇论文的新东西：TAP 负责切分图像，HPS 负责按切分结果从多尺度属性场里取属性并放大尺度。

![Figure 2：CompactSplat 总览。左下是双路编码器和 U-Net，上方绿色框是 TAP，它把输入图切成不同尺寸的块；右侧橙色框是 HPS，从金字塔的不同层按块的层级取属性。D.S. 是 Dense Samples（密集采样，来自高分辨率层），S.S. 是 Sparse Samples（稀疏采样，来自低分辨率层）。（来自论文原文）](./images/pipeline.jpg)

### 4.2 Texture-Aware Partitioner（TAP）

TAP 的输入是一张图 $I \in \mathbb{R}^{C \times H \times W}$，$C$ 是通道数（灰度图 $C=1$，彩色图 $C=3$），$H$ 和 $W$ 是图像的高和宽。再给一个最大块尺寸 $S_{\text{max}}$，<span data-fact="paper">论文取 16</span>。先把图像平面铺成 $S_{\text{max}} \times S_{\text{max}}$ 的大格子，然后对每个块 $B$ 算内部复杂度：

$$
\Delta(B)=\max_{c\in[1,C]}\left(\max_{(x,y)\in B} I_c(x,y)-\min_{(x,y)\in B} I_c(x,y)\right) \tag{1}
$$

逐个符号看：$I_c(x,y)$ 是位置 $(x,y)$ 处第 $c$ 个通道的像素值；$\max_{(x,y)\in B}$ 和 $\min_{(x,y)\in B}$ 分别在这个块的所有像素上取最大和最小，两者之差就是这个通道在块内的亮度跨度；外面再套一层 $\max_{c\in[1,C]}$，取所有通道里跨度最大的那个。所以 $\Delta(B)$ 的含义就是「这个块里最跳的那个颜色通道跳了多少」。一块平坦墙面 $\Delta$ 接近 0，一块横跨百叶窗的 $\Delta$ 接近最大亮度。

切分规则：如果 $\Delta(B) > \tau$ 且块边长大于 1，就把 $B$ 四等分，递归下去；否则停。$\tau$ 是用户给的阈值，也就是上面演示里那个滑块。停下来后每个叶子 $k$ 记录三样东西：归一化中心坐标 $\bm{\mu}_k \in [-1,1]^2$（用 −1 到 1 表示图像的左下到右上），块尺寸 $\bm{b}_k \in [1, S_{\text{max}}]^2$（宽和高各一个数），以及层级索引 $l_k \in [0, \log_2 S_{\text{max}} - 1]$，也就是它是第几层分裂出来的，$S_{\text{max}}=16$ 时 $l_k$ 取 0 到 3，对应 16×16、8×8、4×4、2×2。<span data-fact="paper">对于图像边界和无效视角区域，TAP 用一个二值掩码把没有信息的叶子过滤掉。</span>

拿一个具体数字感受一下：一张 256² 的图，初始有 $(256/16)^2 = 256$ 个块。如果整张图都平坦，最终就只有 256 个高斯；如果全部切到 1×1，就是 65 536 个，回到逐像素。<span data-fact="paper">论文在 RE10K 上实际落在 0.554 GPP，也就是每个视角约 36k 个高斯</span>，说明真实场景里大部分面积仍然被切得很深，合并主要发生在墙面、地板这些区域。

### 4.3 Hierarchical Pyramid Sampler（HPS）

TAP 只回答了「放几个、放哪里」，HPS 回答「每个高斯的属性是什么」。

最直接的做法是对每个叶子块，在全分辨率属性场上取块中心那一格。问题是属性场是高频的，直接取中心点会有混叠，感受野也和块的尺寸不匹配：一个 16×16 的块应该描述整个块的平均状态，而中心点的属性可能只反映块里某一条边。<span data-fact="infer">这和图像金字塔要先用低通再下采样是同一个道理，不下采样直接抽样就是走样。</span>

所以 HPS 先构造一个离散的属性尺度空间：

$$
\mathcal{A}=\{\mathbf{A}_{L-1},\dots,\mathbf{A}_{1},\mathbf{A}_{0}\},\qquad \mathbf{A}_{L-1}=\mathbf{A}_{\text{base}}
$$

$\mathbf{A}_{\text{base}}$ 是 DPT 头输出的全分辨率属性场，$L$ 是层数，$\mathbf{A}_{l}$ 是第 $l$ 层，<span data-fact="paper">每一层由上一层做一次空间低通（局部聚合）得到</span>。下标越大分辨率越高，$\mathbf{A}_0$ 最粗。<span data-fact="guess">论文没有写每层具体的下采样倍率，按块尺寸每分裂一次减半来推断，相邻两层应该是 2 倍关系，这一点需要看代码确认。</span>

然后对每个叶子块做一次离散到连续的查询：

$$
\mathbf{a}_k=\text{GridSample}(\mathbf{A}_{l_k},\bm{\mu}_k) \tag{2}
$$

$\mathbf{A}_{l_k}$ 是和这个叶子层级对应的那一层属性场（叶子越大，层级越低，取的层越粗），$\bm{\mu}_k$ 是叶子中心的归一化坐标，GridSample 是双线性插值取值，$\mathbf{a}_k$ 是取出来的属性向量。<span data-fact="paper">它包含透明度、旋转、球谐系数（描述颜色随视角变化）以及一个相对尺度乘子 $\Delta\mathbf{s}_k$。</span>

最关键的一步是尺度调制：

$$
\mathbf{s}_k=\Delta\mathbf{s}_k\odot\bm{b}_k \tag{3}
$$

$\mathbf{s}_k$ 是这个高斯最终三个轴的尺度，$\Delta\mathbf{s}_k$ 是网络预测的相对乘子，$\bm{b}_k$ 是 TAP 给出的块宽高，$\odot$ 是逐元素相乘。<span data-fact="infer">块尺寸是二维的 $(b_w, b_h)$，而高斯尺度是三维的，论文没有写第三维怎么来；最合理的推断是切平面内的两个轴乘块尺寸，垂直于表面的那个轴保持网络预测的薄厚度，这样高斯才能像 SurfSplat 期望的那样贴在表面上。</span>

这条公式的直觉很清楚：网络不需要自己学「我这是个大块所以要放大」，放大倍数直接由切分结果给出来。一个 16×16 块里的高斯尺度是 1×1 块里的 16 倍，正好铺满整个块。<span data-fact="infer">这也就是为什么高分辨率渲染不出现空洞：基元的物理尺寸本来就比像素大，相机平面细分之后依然能覆盖。</span>

![Figure 1：左边的逐像素分配在每个像素都放一个高斯，墙面被大量冗余基元填满；右边 CompactSplat 按区域复杂度分配，墙面上是少量放大的高斯，纹理丰富的区域保持密集。（来自论文原文）](./images/teaser.jpg)

### 4.4 用一个真实例子走一遍

设想 RE10K 里一个卧室场景，两张 256×256 的输入视角，相机内参和外参已知。

**Input。** 两张 RGB 图 $\{I^1, I^2\}$，各自 3×256×256；相机内参 $\mathbf{k}^1,\mathbf{k}^2$ 和外参 $\mathbf{T}^1,\mathbf{T}^2$。

**多视角分支。**<span data-fact="paper">两张图先过一个 stride 为 4 的 ResNet 风格主干，得到 64×64 的特征图；然后送进 6 层 Swin Transformer 做自注意力和交叉注意力，让两个视角互相看；接着在近远平面之间均匀采 $D=128$ 个候选深度，把另一个视角的特征按每个深度 warp 过来，和当前视角特征做点积，得到 64×64×128 的平面扫描代价体。</span>代价体里每个位置沿深度方向的分布，就是这个像素在各个深度上和另一个视角有多一致。

**单视角分支。**<span data-fact="paper">Depth Anything V2 的 ViT 主干（Ours-B 用 ViT-B）单独提每张图的单目特征，输出分辨率是原图的 1/14，双线性上采样到 64×64，通道数 $C_{\text{m}}$ 对 S/B/L 分别是 64/96/128。</span>这一路的作用是在两视角没有重叠、代价体不可靠的区域补上几何先验。

**U-Net 与深度。**<span data-fact="paper">两路特征沿通道维拼起来，过一个 2D U-Net，输出 64×64×128 的深度候选 logits，沿深度轴 softmax 之后加权求和得到深度图；再用级联结构把深度细化到 128×128，最后用 DPT 头上采样到 256×256。</span>有了深度和相机参数，每个像素反投影就得到高斯中心的 3D 坐标。

**属性场。**<span data-fact="paper">另一个 DPT 头以「输入图 + 预测深度 + 编码器特征」的拼接为条件，输出 256×256 的属性场 $\mathbf{A}_{\text{base}}$：透明度、旋转四元数、球谐系数、尺度乘子 $\Delta\mathbf{s}$。</span>然后逐级低通得到 $\mathbf{A}_0$ 到 $\mathbf{A}_3$。

**TAP。** 以第一张视角为例。16×16 的初始格子铺满 256²。卧室左侧那面墙，一块 16×16 区域里亮度从 0.55 缓变到 0.57，$\Delta=0.02$；取 $\tau=0.03$，$\Delta \le \tau$，不再分裂，这个 16×16 块就是一个叶子，$l_k=0$。窗户那块，百叶窗条纹明暗交替，$\Delta$ 接近 0.7，远大于 $\tau$，一路分裂到 2×2 甚至 1×1，$l_k=3$。床头柜的边缘横跨了物体和背景，也被切到最细。

**HPS。** 墙面那个 16×16 叶子去 $\mathbf{A}_0$（最粗层）取属性：这一层是对 $\mathbf{A}_{\text{base}}$ 做了四次低通的结果，代表这一整块墙的平均颜色和朝向。取出的 $\Delta\mathbf{s}_k$ 乘上 $\bm{b}_k=(16,16)$，高斯在切平面内放大 16 倍，一个高斯盖住整块墙。百叶窗的 2×2 叶子去 $\mathbf{A}_3$（几乎全分辨率）取属性，$\bm{b}_k=(2,2)$，高斯保持很小，条纹细节得以保留。

**Output。**<span data-fact="paper">每个视角大约 36k 个高斯，两个视角合计 72.6k，每个高斯有中心、尺度、旋转、透明度和球谐系数五组参数。</span><span data-fact="paper">渲染前经过 SurfSplat 的表面连续性先验和强制 alpha 混合处理，然后用 2DGS 光栅化得到新视角的 RGB、深度和法线图。</span>

为了理解为什么「一个像素一个高斯」在高分辨率下会崩，看一眼 3DGS 的渲染公式。把像素颜色写成按深度排序的 $N$ 个高斯的加权和：

$$
C=\sum_{i=1}^{N} c_i\,\alpha_i\prod_{j=1}^{i-1}(1-\alpha_j)
$$

$c_i$ 是第 $i$ 个高斯投影到这个像素的颜色，$\alpha_i$ 是它在这个像素处的有效不透明度（由高斯在屏幕上的二维协方差和像素中心的距离决定），$\prod_{j=1}^{i-1}(1-\alpha_j)$ 是前面所有高斯都没挡住光线的透过率乘积。整式的意思是：颜色按从近到远做 alpha 混合。<span data-fact="infer">像素级高斯的屏幕协方差在训练分辨率下刚好覆盖一个像素，渲染分辨率提高 4 倍后，相邻高斯的投影之间距离变成原来以像素计的 4 倍，每个高斯只覆盖一个角落，很多像素上所有 $\alpha_i$ 都接近 0，于是颜色接近背景，这就是空洞。</span>CompactSplat 的大高斯在这个像素上有可观的 $\alpha$，表面就被填满了。

![Figure 3：三个放大倍数下的 RGB 与深度对比。蓝框 ×1，绿框 ×2，红框 ×4。传统表示在高倍下出现空洞和假的近场深度，CompactSplat 的放大基元把表面铺满。（来自论文原文）](./images/exp0.jpg)

### 4.5 训练策略与损失

训练目标只有渲染监督：

$$
L_{\text{total}}=\sum_{m=1}^{M}\Big(\operatorname{MSE}\big(I^{m}_{\text{render}},I^{m}_{\text{gt}}\big)+\lambda\cdot\operatorname{LPIPS}\big(I^{m}_{\text{render}},I^{m}_{\text{gt}}\big)\Big) \tag{4}
$$

$M$ 是一个 batch 里的样本数，$I^{m}_{\text{render}}$ 和 $I^{m}_{\text{gt}}$ 分别是第 $m$ 个样本的渲染图和真值图，MSE 是逐像素均方误差，管像素级保真；LPIPS 是基于深度特征的感知相似度，管纹理和结构；$\lambda$ 是两者的权重，<span data-fact="paper">论文沿用 pixelSplat、MVSplat、DepthSplat 的设置取 0.05</span>。

真正需要设计的是怎么让一套权重适应所有 $\tau$。<span data-fact="paper">论文说如果从头就同时优化多视角几何一致性和动态剪枝，训练会严重不稳定。</span>所以分两阶段：

1. **稠密几何初始化。** 固定 $\tau=0$。此时 TAP 永远分裂到底，整个场景都是最高层级，HPS 退化成在全分辨率属性场上逐像素取样，网络就是一个普通的像素对齐模型。这一阶段专心学多视角对应和深度。
2. **稀疏感知微调。** 几何收敛后，每次迭代从均匀分布 $\tau\sim\mathcal{U}(0,\tau_{\text{max}})$ 里随机采一个阈值，$\tau_{\text{max}}$ 取 0.02。网络于是见过从几乎全保留到大幅合并的各种切分，被迫学会在不同层级上预测正确的尺度乘子，让大块上的高斯真的能铺满。

<span data-fact="paper">实现细节：AdamW 加余弦退火，预训练的单目主干学习率 $2\times10^{-6}$，新初始化的层 $2\times10^{-4}$；Ours-S 训练 300k 步、batch 16，Ours-B 和 Ours-L 训练 600k 步、batch 8，全部在 A100 上完成。</span>

## 5. 相比其他工作的增量

**方法层面的增量有两个。** 第一，把「基元放哪里」从一个隐式的、由分辨率决定的过程，变成图像空间里显式的四叉树切分，这是一个很干净的建模选择，没有引入新的可学习模块。第二，尺度调制 $\mathbf{s}_k=\Delta\mathbf{s}_k\odot\bm{b}_k$ 把切分结果直接注入几何参数，让「用一个大高斯铺满一块」这件事成为网络结构自带的归纳偏置，而不是靠数据学出来的。

**实验层面的增量是「一个模型，多个工作点」。** 现有方法要减少高斯数量只能重训一个更小的模型或者训练后剪枝；CompactSplat 改一个阈值就行，这是它和 TokenGS、VolSplat 这类方法相比最实用的差异。

不过作为审稿人，我需要核对论文的几个强 claim。

论文摘要说「在 RealEstate10K、DL3DV 和 ScanNet 上持续优于先前方法」。先看 RE10K 主表：

```chart
{
  "type": "line",
  "title": "渲染分辨率升高时各方法的 PSNR（RealEstate10K，HRRC 协议）",
  "x": { "label": "渲染分辨率（边长，像素）", "domain": [128, 1152], "ticks": [256, 512, 1024] },
  "y": { "label": "PSNR (dB)", "domain": [15, 29] },
  "series": [
    { "name": "MVSplat (131k)", "points": [[256, 26.36], [512, 20.41], [1024, 17.97]], "color": "kohaku", "dashed": true },
    { "name": "DepthSplat (131k)", "points": [[256, 27.5], [512, 20.03], [1024, 16.39]], "color": "wakatake", "dashed": true },
    { "name": "SurfSplat (131k)", "points": [[256, 27.54], [512, 26.33], [1024, 24.9]], "color": "tokiwa" },
    { "name": "CompactSplat-B (72.6k)", "points": [[256, 27.52], [512, 26.33], [1024, 25.24]], "color": "kokikuchinashi" }
  ],
  "marks": [{ "type": "hline", "y": 20, "label": "PSNR 20 dB 以下基本不可用", "color": "kohaku" }],
  "caption": "数据来自论文 Table 1 的 PSNR 列。虚线是逐像素 3DGS 方法，实线是 SurfSplat 系。高分辨率下的主要差距来自 SurfSplat 的 2DGS 底座，CompactSplat 在 1024² 上再多了 0.34 dB。"
}
```

三个观察。第一，<span data-fact="paper">CompactSplat-B 在 256² 上是 27.52 dB，和 SurfSplat 的 27.54 持平（LPIPS 0.118 对 0.112 略差），高斯数减少 45%。</span>这是论文最硬的一个结果，同画质、一半基元。第二，<span data-fact="paper">1024² 上 25.24 对 24.90，多 0.34 dB，LPIPS 0.276 对 0.320。</span>这部分提升是四叉树分配自己的贡献。第三，和 MVSplat、DepthSplat 的巨大差距（+7 dB 以上）几乎全是 SurfSplat 底座带来的，<span data-fact="infer">把它算作本文的贡献有失公平，论文的叙述没有把这两部分拆开。</span>

ACID 数据集上的数字对「持续优于」这个说法更不利。<span data-fact="paper">256² 上 CompactSplat 是 27.99 dB，SurfSplat 28.34，pixelSplat 28.28，HiSplat 28.74；平均 PSNR 26.15，低于 pixelSplat 的 27.48。</span>它的优势只在 1024²（24.06 对 SurfSplat 的 21.25）。<span data-fact="infer">论文用「highly competitive」和「frequently surpasses」来描述，对 ACID 上的标准分辨率指标而言是偏乐观的概括。</span>

跨数据集泛化同理：

```chart
{
  "type": "bars",
  "title": "跨数据集平均 PSNR（ScanNet / DL3DV / DTU 三个数据集的平均，模型只在 RE10K 上训练）",
  "x": { "label": "方法" },
  "y": { "label": "平均 PSNR (dB)", "domain": [17, 22] },
  "series": [
    {
      "name": "Avg PSNR",
      "color": "kokikuchinashi",
      "points": [["DepthSplat", 20.98], ["SurfSplat", 21.08], ["HiSplat", 20.45], ["pixelSplat", 19.85], ["CompactSplat", 20.21], ["MVSplat", 18.83]]
    }
  ],
  "legend": false,
  "caption": "数据来自论文附录 Table 3 的 Average 列。CompactSplat 落后 SurfSplat 0.87 dB，DL3DV 单项差距 1.81 dB，但 GPP 只有对方的 0.69 倍。"
}
```

论文把这组结果描述为「和 SurfSplat 相当」。<span data-fact="infer">0.87 dB 的平均差距和 DL3DV 上 1.81 dB 的差距，换来高斯数减少 31%，这是一个 trade-off，不能叫「相当」。</span>更合理的解读是：纹理驱动的合并策略在训练分布之外更激进地牺牲了画质，户外和物体中心场景的纹理统计和 RE10K 的室内视频不同。

## 6. 多个改进中哪个最有效

先说清楚一个事实：<span data-fact="paper">这篇论文没有任何组件消融。</span>没有「去掉 TAP」「去掉尺度调制」「单阶段训练」的对照实验，也没有和「均匀把 2×2 像素合并成一个高斯」这种最朴素的降采样基线比较。所以下面哪些是论文证据、哪些是我的推断，需要分开说。

**论文给了什么证据。** 一是模型规模：

```chart
{
  "type": "bars",
  "title": "三个模型规模在不同渲染分辨率下的 PSNR（RealEstate10K）",
  "x": { "label": "渲染分辨率" },
  "y": { "label": "PSNR (dB)", "domain": [24, 28.2] },
  "series": [
    { "name": "Ours-S (ViT-S, 300k 步)", "points": [["256²", 27.09], ["512²", 26.07], ["1024²", 25.12]], "color": "usugaki" },
    { "name": "Ours-B (ViT-B, 600k 步)", "points": [["256²", 27.52], ["512²", 26.33], ["1024²", 25.24]], "color": "kokikuchinashi" },
    { "name": "Ours-L (ViT-L, 600k 步)", "points": [["256²", 27.57], ["512²", 26.36], ["1024²", 25.25]], "color": "tokiwa" }
  ],
  "caption": "数据来自论文 Table 1。S 到 B 提升 0.44 dB，B 到 L 只有 0.04 dB，三个规模的高斯数完全相同。"
}
```

S 到 B 涨了 0.44 dB，B 到 L 只涨 0.04 dB，容量在 ViT-B 就饱和了。三个规模的高斯数都是 72.6k，说明高斯数量只由 τ 决定，和网络大小无关，这和设计是一致的。

二是阈值扫描。<span data-fact="paper">Figure 4 展示了 τ 从小到大时 GPP 和各项指标的关系，论文的描述是「在一个合理的操作范围内，降低 GPP 只带来微小的指标退化」，并把这条曲线称为 Pareto 前沿。</span>论文没有给出曲线上的具体数值，<span data-fact="guess">我无法从正文判断「微小」具体是多少 dB，也无法判断 GPP 压到 0.39 时 PSNR 掉了多少。</span>

三是不同 GPP 下的定性结果：

![Figure 5：同一个场景在 0.39 / 0.49 / 0.85 GPP 下的 RGB、深度与法线。低 GPP 用放大的基元铺出更平滑的表面，高 GPP 保留更锐利的边缘但也更容易看到离散的 splat 颗粒。（来自论文原文）](./images/gpp-qualitative.jpg)

这张图透露的信息其实比论文正文说的多。低 GPP 一侧的深度图更平滑，高 GPP 一侧的天花板上出现了网格状的离散痕迹。<span data-fact="infer">这意味着「更多高斯」并不总是更好，像素级的密集基元在平坦表面上反而会产生颗粒感，合并之后表面更干净。</span>这也侧面支持了尺度调制的有效性：大高斯确实能贴着平面铺开，否则低 GPP 的深度图上应该看到洞。

**我的判断。** 如果把整篇论文的「改进」拆成五项：SurfSplat 底座（2DGS + SCP + FAB）、TAP 四叉树分配、HPS 尺度空间采样、尺度调制 $\Delta\mathbf{s}\odot\bm{b}$、两阶段课程训练，那么：

- <span data-fact="infer">对最终指标贡献最大的是 SurfSplat 底座，它一个就贡献了 1024² 上相对 MVSplat 的 +6.9 dB，但它不是本文的新贡献。</span>
- <span data-fact="infer">本文新贡献里最有效的是尺度调制。理由是它是唯一把「块大」和「高斯大」硬绑在一起的机制，没有它，从粗层级采出来的高斯仍然是像素尺度，大块上会出现大面积空洞，整个分配方案就不成立。Figure 5 低 GPP 下依然完整的表面是对这一点的间接验证。</span>
- <span data-fact="infer">两阶段课程排在第二。它解决的是训练稳定性，论文说单阶段不稳定但没有给对比曲线，我倾向于相信这个经验判断，因为随机切分会让同一个像素在不同迭代里对应不同尺度的监督信号。</span>
- HPS 的多尺度采样相对于「直接在全分辨率场上取块中心」的增益，<span data-fact="guess">论文完全没有证据，我猜有但不会很大，主要影响的是大块上的混叠。</span>

最想看到但没看到的实验是：把 SurfSplat 的输出按固定 2×2、4×4 块合并（尺度同比例放大），不做内容自适应，看 PSNR 掉多少。如果均匀合并就能做到 27.4 dB，那四叉树的价值只剩「可调节」这一点；如果均匀合并掉到 26 dB 以下，内容自适应才是核心。这个问题论文留给读者自己猜了。

## 7. 不足与开放问题

**论文自己承认的两条。**<span data-fact="paper">一是四叉树依赖正交的刚性网格，形状感知或语义驱动的切分可能把 Pareto 前沿推得更远；二是只消除了单个视角内部的冗余，多个源视角看到重叠几何时产生的视角间冗余没有处理。</span>第二条其实是数量上的大头：72.6k 仍然是「每个视角各自预测、简单并集」，两视角的冗余原封不动。

**审稿人视角的额外质疑。**

1. **纹理不等于几何复杂度。** 论文说纹理复杂度是保守上界，这只在一个方向上成立。反过来的失败模式是「几何复杂但纹理平坦」：白色雕塑贴着白墙、浅色物体在浅色背景上的深度断裂。这类区域 $\Delta$ 很小，会被合并成大块，一个放大的高斯横跨深度断裂，几何就错了。<span data-fact="infer">论文的实验数据集里这种场景不多，所以没有暴露；ScanNet 上落后 SurfSplat 0.4 dB 可能与此有关，但这是猜测。</span>更稳的做法是把 TAP 的输入换成或加上预测深度的不连续图，代价是 TAP 就不再独立于网络了。

2. **大块内的颜色被平均掉了。** 大块从粗层级取属性，粗层级是低通结果，所以一个 16×16 块只能有一种平均颜色。<span data-fact="infer">块内有平滑渐变（光照、阴影）时，大高斯只能给出一个常数，这是低 GPP 下细节损失的来源。</span>Figure 5 低 GPP 一侧的模糊与此一致。一种可能的改进是让球谐系数保留全分辨率、只对几何属性做低通。

3. **没有组件消融，也没有均匀合并的对照。** 上面已经说过，这是最影响这篇论文可信度的一点。方法本身是干净的，但「每个部件各贡献多少」在论文里是空白。

4. **「持续优于」是过度概括。** ACID 的 256² 指标和跨数据集平均都落后于 SurfSplat，<span data-fact="infer">更准确的说法是「在 RE10K 上同画质减半基元，在高分辨率渲染上略优于 SurfSplat，在分布外数据上以约 1 dB 换取 30% 的基元减少」。</span>

5. **效率只有数量，没有系统指标。** 论文多次提到 memory footprint 和 rendering overhead，但全文没有报告显存占用、渲染帧率或者模型推理时间。<span data-fact="infer">高斯数量减少 45% 理论上线性和渲染开销同比例下降，但四叉树切分、GridSample 和不同尺寸块的批处理都有额外开销，实际加速比需要实测。</span>

6. **τ 的量纲没有交代。** $\tau_{\text{max}}=0.02$ 这个数很小，<span data-fact="guess">如果像素值归一化到 [0, 1]，它意味着块内亮度跨度超过 2% 就分裂，真实图像里很少有这么平的区域，但论文报告的 GPP 又是 0.554，这两者之间的关系我不看代码核对不了。</span>复现时需要先确认这一处。<span data-fact="paper">官方仓库的复现说明（docs/REPRODUCIBILITY.md）印证了这个担心，见下面第 8 点。</span>

7. **实验设置窄。** <span data-fact="paper">需要已知相机位姿；Table 4 的脚注说明输入是两张 256×256 的图；LoD 范围写成 $[0, \log_2 S_{\text{max}}-1]$，但切分规则又允许分裂到 1×1，1×1 的叶子属于哪一层论文没说清。</span>更多输入视角、更高输入分辨率、无位姿设定下的表现都是未知数。

8. **开源代码与论文方法不一致。** <span data-fact="paper">官方仓库的复现说明明确写着：当前快照尚未验证能复现论文结果；TAP 的分裂统计量从论文的「块内各通道极差」改成了「相对块均值的最大绝对偏差」，阈值在两种统计量之间不能互换；训练阈值区间默认是 [0.02, 0.1] 而论文是 $U(0, 0.02)$；主评估论文用固定阈值 0.02，当前代码在测试时仍随机采样阈值；论文的「密集初始化 + 逐步收紧」两阶段训练没有自动调度器，要手工配置；HPS 的采样方式也不同。</span>也就是说，现在拉下来的代码跑出来的不是论文里的方法，README 也提醒在解读结果前先看这份说明。<span data-fact="infer">这对一篇以「切分准则」为核心贡献的论文来说是比较严重的缺口：读者无法独立验证 72.6k / 27.52 dB 这组数字，也无法判断第 3 点里缺的组件消融到底会怎样。</span>仓库的 roadmap 里「端到端验证与论文匹配的配置和权重」一项仍是未勾选状态。

总的来说，这是一篇思路清晰、工程上很可能有效的方法论文：它用一个几乎零参数的图像空间切分替代了刚性的像素对齐，并用一条简单的尺度调制把切分结果注入几何。它的主结果（RE10K 上减半基元不掉画质）是可信的。它的问题在于证据链不完整，没有消融，没有和最朴素的替代方案比较，对外分布数据的描述也偏乐观。<span data-fact="infer">如果后续工作能补上均匀合并的对照，再把 TAP 的依据从 RGB 纹理换成几何不连续，这条线会更有说服力。</span>

## 参考

- He et al. CompactSplat: Spatially Adaptive Gaussian Distribution for Feedforward Scene Reconstruction. arXiv 2610.13177, 2026.
- He et al. SurfSplat: Conquering Feedforward 2D Gaussian Splatting with Surface Continuity Priors. arXiv 2602.02000, 2026.
- Charatan et al. pixelSplat. CVPR 2024. Chen et al. MVSplat. ECCV 2024. Xu et al. DepthSplat. arXiv 2410.13862.
- Tang et al. HiSplat. 2024. Ren et al. TokenGS. 2026. An et al. C3G. 2025. Wang et al. VolSplat. ECCV 2026.
- Kerbl et al. 3D Gaussian Splatting for Real-Time Radiance Field Rendering. SIGGRAPH 2023.
