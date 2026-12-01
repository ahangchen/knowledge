---
title: "unCLIP（DALL·E 2）：先想好图像的 CLIP 嵌入，再用扩散模型画出来"
slug: unclip-2022
parent: text-to-image
link: https://arxiv.org/abs/2204.06125
venue: arXiv 预印本 2022（OpenAI）
date: 2026-12-01
authors: Aditya Ramesh, Prafulla Dhariwal, Alex Nichol, Casey Chu, Mark Chen（OpenAI）
tags: [文生图, CLIP, 扩散模型, unCLIP, 先验模型, 图像编辑]
summary: "unCLIP 是 DALL·E 2 背后的系统：一个先验把 caption 映射成 CLIP 图像嵌入，一个 35 亿参数的扩散解码器再把嵌入画成 64×64 图像并两级上采样到 1024。相比 GLIDE，人评真实感持平（48.9% 胜率）、多样性大幅领先（70.5%），MS-COCO 零样本 FID 10.39。最大疑点是 CLIP 嵌入不绑定属性与物体，颜色混淆和文字渲染明显弱于 GLIDE。"
---

## 论文信息

- **论文地址**：<https://arxiv.org/abs/2204.06125>（2022-04-13 提交，仅 arXiv 预印本，未在会议或期刊发表）
- **代码地址**：未开源（截至 2026-12-01，arXiv 页面与 OpenAI 官方博客均未给出官方仓库；社区复现 [lucidrains/DALLE2-pytorch](https://github.com/lucidrains/DALLE2-pytorch) 非官方）
- **项目主页**：未单独提供；发布时的官方博客是 [DALL·E 2](https://openai.com/index/dall-e-2/)（2022-04-06，是产品发布博客，不是论文项目页）
- **作者与机构**：Aditya Ramesh、Prafulla Dhariwal、Alex Nichol、Casey Chu、Mark Chen，全部来自 OpenAI（美国旧金山）。<span data-fact="prior">OpenAI 是 2015 年成立的人工智能研究公司，CLIP（Radford et al., 2021）、GLIDE（Nichol et al., 2022）、扩散模型 ADM（Dhariwal & Nichol, 2021）均出自其手，本文五位作者分别是一作 DALL·E、ADM、GLIDE 和 CLIP 的核心成员。</span>

> **审稿人速览**：这篇论文把文生图拆成两级：先用先验模型从 caption 生成一个 CLIP 图像嵌入，再用扩散解码器把嵌入"反编译"成图像。因为场景语义在第一阶段就冻结在嵌入里，解码器上的 classifier-free guidance 只提升真实感、不压缩多样性。最关键的数字：相对 GLIDE，人评真实感胜率 48.9%（持平）、caption 相似度 45.3%（略输）、多样性 70.5%（大胜），MS-COCO 零样本 FID 10.39。最大的疑点：CLIP 嵌入本身不绑定属性与物体，论文自己承认"红方块叠蓝方块"这类 prompt 比 GLIDE 错得更多，文字渲染也不行。

## 1. Research Problem

论文要解决的问题是：怎样把 CLIP 学到的图像表示拿来做图像生成，并让文本条件生成同时获得高真实感和高多样性。

这个问题为什么难，有两层背景。

第一层是 CLIP 表示好用但不可逆。<span data-fact="paper">CLIP 嵌入对图像分布偏移鲁棒、零样本能力强、在大量视觉语言任务上微调后拿到 SOTA；但 CLIP 只是一个编码器，没有解码器，无法从嵌入得到图像。</span>如果能训练一个解码器近似求逆 CLIP 图像编码器，那么除了文生图，还能顺带得到图像变体、图像插值、语言引导编辑，以及一个观察"CLIP 到底看见了什么"的工具。

第二层是扩散模型的真实感与多样性此消彼长。<span data-fact="paper">扩散模型在图像和视频生成上已经刷新 SOTA，但为了拿到最好结果必须用 guidance，而 guidance 提升样本保真度（对图像来说就是真实感）的代价是牺牲多样性。</span>GLIDE 作为 35 亿参数的文本条件扩散模型，正是在这个权衡里取了偏真实感的一端。

论文要回答的是：把生成过程分解为"文本 → CLIP 图像嵌入 → 图像"两级之后，能不能既吃到 guidance 的真实感，又不付多样性的代价。解决后的价值是直接的产品能力：DALL·E 2 的文生图、变体生成和语言引导编辑都建立在这个结构上。

## 2. Prior Work

此前的路线按生成模型类别分。

**GAN 路线**。<span data-fact="paper">AttnGAN、DM-GAN、DF-GAN、XMC-GAN、LAFITE 等都在公开的 caption 数据集上训练 GAN；XMC-GAN 和 LAFITE 把 MS-COCO 上的 FID 推到 9.33 和 8.12，但都是在 COCO 训练集上训练的。</span>局限是机制层面的：GAN 的隐空间没有和语言对齐，想做语言引导编辑只能靠摸索隐空间方向。

**离散自回归路线**。<span data-fact="paper">DALL·E（Ramesh et al., 2021）、CogView（Ding et al., 2021）把 VQ-VAE 的思路搬到文本条件生成，训练自回归 Transformer 先输出文本 token 再输出图像 token；Make-A-Scene（Gafni et al., 2022）则条件在分割掩码上。</span>局限是生成分辨率受 token 网格限制，并且隐式重排依赖外部的 CLIP 打分。

**扩散路线**。<span data-fact="paper">GLIDE（Nichol et al., 2021）用连续扩散加文本编码器，ADM（Dhariwal & Nichol, 2021）提出 classifier guidance，Ho & Salimans (2022) 提出 classifier-free guidance，GLIDE 证明 classifier-free 比 CLIP guidance 更好。</span>局限是 guidance 会把同一 caption 下的样本语义拉到一起，Figure 9 里 GLIDE 随 guidance 增大相机角度、颜色、大小都趋同。

**直接条件在 CLIP 嵌入上的生成模型**。<span data-fact="paper">Zhou et al. (2021) 让 GAN 条件在随机扰动的 CLIP 图像嵌入上，发现能泛化到 CLIP 文本嵌入；Crowson (2021) 训练条件在 CLIP 文本嵌入上的扩散模型；Wang et al. (2022) 训练条件在 CLIP 图像嵌入上的自回归模型；Bordes et al. (2022) 用对比表示条件化扩散模型，再用核密度估计采样表示做两阶段生成。</span>论文与最后一条的区别有两点：用的是多模态对比表示而不是纯图像表示；第一阶段用条件于文本的强生成模型，而不是 KDE。

## 3. Core Intuition

核心直觉一句话：先决定"画的是一张什么样的图"（CLIP 嵌入），再决定"这张图具体长什么样"（像素）。

CLIP 图像嵌入是一个压缩比极高的摘要，它保留了 CLIP 认得出的语义和风格，丢掉了 CLIP 不关心的细节。一个嵌入可以对应无数张图，所以解码器不是确定性的，而是以这个嵌入为条件的生成模型。文本一侧同理：一个 caption 也对应无数张图，文本嵌入和图像嵌入不在同一个点上，所以不能把文本嵌入直接当图像嵌入喂给解码器，需要一个先验把 caption "翻译"成一个合理的图像嵌入。

这个分解为什么能躲开 guidance 的多样性代价：场景语义已经在第一阶段由先验采样进嵌入里，解码器做 guidance 时只能改善光照、阴影这类视觉质量，改不了语义。

```chart
{ "type": "flow", "title": "两级分解：语义在前，像素在后", "nodes": [
  { "id": "cap", "label": "caption", "sub": "一句话描述", "col": 0 },
  { "id": "pr", "label": "先验 P(zi|y)", "sub": "文本 → CLIP 图像嵌入", "color": "kokikuchinashi", "col": 1 },
  { "id": "zi", "label": "CLIP 图像嵌入", "sub": "冻结场景语义与风格", "color": "kokikuchinashi", "col": 2 },
  { "id": "dec", "label": "扩散解码器", "sub": "64×64，可加 guidance", "col": 3 },
  { "id": "up", "label": "两级上采样", "sub": "64 → 256 → 1024", "col": 4 }
], "edges": [["cap","pr"],["pr","zi"],["zi","dec"],["dec","up"]], "caption": "按论文 Figure 2 与第 2 节整理。橙色标出本文新增的部分：先验模型，以及作为中间表示的 CLIP 图像嵌入；解码器沿用 GLIDE 架构。" }
```

看中间一格：它把流程切成两半。前一半决定内容，后一半决定画质，guidance 只作用在后一半。

## 4. Method

### 4.1 整体分解

设图像为 $x$，caption 为 $y$，$z_i$ 和 $z_t$ 分别是 CLIP 的图像嵌入和文本嵌入。生成栈由两部分组成：

$$P(x\mid y)=P(x,z_i\mid y)=P(x\mid z_i,y)\,P(z_i\mid y)$$

逐符号看：$P(z_i\mid y)$ 是先验，给定 caption 产生 CLIP 图像嵌入；$P(x\mid z_i,y)$ 是解码器，给定图像嵌入（可选地再给 caption）产生图像。第一个等号成立是因为 $z_i$ 是 $x$ 的确定性函数，所以 $P(x\mid y)=P(x,z_i\mid y)$；第二个等号是概率链式法则。直觉：先掷一次骰子决定嵌入，再掷一次骰子决定像素。举个具体例子，caption 是"一只戴贝雷帽的柴犬"，先验采样的 $z_i$ 决定了"柴犬、贝雷帽、黑色高领、正面半身"这些内容，解码器在这个 $z_i$ 下可以生成毛发纹理、背景、姿态各不相同的很多张图。

![Figure 2：unCLIP 总览。虚线上方是 CLIP 的训练，学到文本和图像的联合表示空间；虚线下方是文生图过程：CLIP 文本嵌入先经过自回归或扩散先验得到图像嵌入，再用它条件化扩散解码器。注意 CLIP 在先验和解码器训练期间是冻结的（来自论文原文）](./images/pipeline.jpg)

看虚线下方的两个方框：先验和解码器是分开训练的，CLIP 始终冻结。这意味着任何 CLIP 没编码进去的信息，后面的解码器都拿不到。

### 4.2 解码器

<span data-fact="paper">解码器在 GLIDE 架构上改：把 CLIP 嵌入投影后加到时间步嵌入上，同时投影成 4 个额外 token 拼到 GLIDE 文本编码器输出的序列后面。保留文本条件通路是假设它能补上 CLIP 抓不住的语言细节（比如变量绑定），但论文后面承认这条路帮助不大。</span>

为了启用 classifier-free guidance，训练时随机把 CLIP 嵌入置零（或换成可学习嵌入）10% 的时间，随机丢掉 caption 50% 的时间。<span data-fact="paper">解码器基础分辨率 64×64，之后训练两个扩散上采样器：64→256 用余弦噪声调度、320 通道、每分辨率 3 个 resblock，训练时对条件图像做高斯模糊；256→1024 用线性调度、192 通道、深度 2，用 BSR 退化；两者都不用注意力层，也不条件在 caption 上，推理分别用 DDIM 27 步和 15 步。</span>

### 4.3 先验：自回归 vs 扩散

论文试了两种先验，输入都是 caption $y$ 和它的 CLIP 文本嵌入 $z_t$：

- **自回归先验**。<span data-fact="paper">先对 $z_i$ 做 PCA：用 SAM 训练的 CLIP 表示空间秩大幅降低，只保留 1024 维中的 319 个主成分就能保住几乎全部信息（重建均方误差小于 1%）；每个主成分量化成 1024 个桶，按特征值从大到小排成序列，用因果掩码的 Transformer 预测。caption 和 $z_t$ 作为前缀，再前置一个表示 $z_i\cdot z_t$ 点积（量化后）的 token，采样时从点积分布的前一半取值。</span>
- **扩散先验**。<span data-fact="paper">一个 decoder-only Transformer，因果掩码，输入序列依次是：编码后的文本、$z_t$、扩散时间步嵌入、加噪的 $z_i$、最后一个 token；最后这个 token 的输出用来预测未加噪的 $z_i$。不用 $\epsilon$-预测，而是直接预测 $z_i$，用均方误差损失；不加点积条件，而是采样时生成两个 $z_i$ 取点积更大的那个；推理用 Analytic DPM 64 步。</span>

扩散先验的损失：

$$L_{\text{prior}}=\mathbb{E}_{t\sim[1,T],\,z_i^{(t)}\sim q_t}\big[\lVert f_{\theta}(z_i^{(t)},t,y)-z_i\rVert^2\big]$$

逐符号看：$t$ 是扩散步，均匀取自 $[1,T]$；$z_i^{(t)}$ 是第 $t$ 步加噪后的图像嵌入，服从前向过程 $q_t$；$f_\theta$ 是先验 Transformer，输入加噪嵌入、时间步和 caption，输出对干净嵌入的预测；$\lVert\cdot\rVert^2$ 是平方范数；$\mathbb{E}$ 是对 $t$ 和噪声的期望。直觉：和图像扩散的 $\epsilon$-预测一样，只是预测目标从噪声换成了干净的嵌入向量，维度从像素变成了 1024。

规模上（附录 C）：<span data-fact="paper">解码器是 35 亿参数的 GLIDE 模型，250 步采样；自回归先验的文本编码器宽 2048、24 块，解码器宽 1664、24 块；扩散先验是宽 2048、24 块的 Transformer。CLIP 用 ViT-H/16 图像编码器（宽 1280、32 块）和宽 1024、24 块的文本编码器，在 CLIP 和 DALL·E 两个数据集上训练，共约 6.5 亿张图；解码器、上采样器和先验只用 DALL·E 的约 2.5 亿张图，论文说加入更嘈杂的 CLIP 数据会降低样本质量。</span>

### 4.4 双部隐表示与三种图像操作

任意图像 $x$ 都能编码成一个双部隐表示 $(z_i,x_T)$：$z_i$ 是 CLIP 认出的部分，$x_T$ 是解码器在条件 $z_i$ 下对 $x$ 做 DDIM 反演得到的、保存重建所需残差信息的隐变量。两者一起足以让解码器精确重建 $x$。由此得到三种操作：

- **变体**：<span data-fact="paper">固定 $(z_i,x_T)$，用 $\eta>0$ 的 DDIM 采样。$\eta=0$ 时确定性重建原图，$\eta$ 越大随机性越强，生成以原图为中心的变体。哪些信息跨样本不变，就是 CLIP 嵌入保留的；哪些变了，就是丢掉的。</span>
- **插值**：<span data-fact="paper">对两张图的 $z_{i_1},z_{i_2}$ 做球面插值 $z_{i_\theta}=\text{slerp}(z_{i_1},z_{i_2},\theta)$，$\theta$ 从 0 到 1，再把 DDIM 隐变量固定为随机采样值，得到无穷多条两端不一定是原图的轨迹。</span>
- **文本差分（text diff）**：<span data-fact="paper">新描述的文本嵌入 $z_t$ 减去描述当前图像的文本嵌入 $z_{t_0}$，归一化得到差向量 $z_d=\text{norm}(z_t-z_{t_0})$，然后在 $z_i$ 和 $z_d$ 之间球面插值，$\theta$ 线性增加到 0.25 到 0.50 之间，解码时固定 DDIM 噪声为 $x_T$。</span>

![Figure 5：文本差分。每行从左到右是在图像嵌入和"两张描述的文本嵌入之差"之间插值，并用 DDIM 反演精确重建第一列，每行固定解码器噪声（来自论文原文）](./images/text_diff_cat.jpg)

看从左到右：从"一张猫的照片"滑向"超级赛亚人猫的动漫画"，构图和姿态保留，风格和内容随插值系数变化。因为 CLIP 把文本和图像放进同一个空间，这个方向不需要在 GAN 隐空间里靠运气找。

### 4.5 一个具体例子走完 Input → Output

caption「a teddy bear on a skateboard in times square」。第一步，冻结的 CLIP 文本编码器给出 $z_t$；第二步，扩散先验以 $(y,z_t)$ 为条件，从噪声出发迭代 64 步得到 $z_i$，生成两个候选取点积更大的；第三步，35 亿参数解码器以 $z_i$（投影后加到时间步嵌入、并作为 4 个 token）和 caption 为条件，在 64×64 上做 250 步扩散采样，guidance scale 1.25；第四步，两个上采样器依次把图放大到 256 和 1024。输出就是 Figure 1 里那张时代广场滑滑板的泰迪熊。换成"先 CLIP 编码一张已有照片得到 $(z_i,x_T)$"，同样的解码器就能做变体和编辑。

### 4.6 用解码器窥探 CLIP 隐空间

<span data-fact="paper">在 Typographic Attack（Goh et al., 2021）里，苹果上贴着"iPod"字条会让 CLIP 把它判成 iPod。unCLIP 的 CLIP 给出 Granny Smith 0.02%、iPod 99.98%，但解码器生成的仍然是苹果，从不生成 iPod。</span>这说明 CLIP 的输出概率和它的嵌入里保留的信息不是一回事，解码器可以用来直接可视化 CLIP 编码器"看见"了什么。<span data-fact="paper">另一个工具是 PCA 重建：用从少到多的主成分重建嵌入再解码，前几个主成分保留场景里有哪类物体这类粗粒度语义，后面的主成分才编码具体形状和细节。</span>

## 5. 相比其他工作的增量

**方法层面**：（1）提出 unCLIP 两级栈，把 CLIP 图像编码器用一个条件扩散解码器近似求逆；（2）给出在 CLIP 隐空间训练扩散先验的方法，证明它比自回归先验更省算力、质量更高；（3）基于双部隐表示 $(z_i,x_T)$ 的变体、插值、文本差分三种零样本编辑；（4）多样性人评协议：给标注者看两组 4×4 网格选哪组更多样。

**实验层面**：与 GLIDE 的三项人评、MS-COCO 零样本 FID、guidance scale 扫描下的多样性—真实感权衡、用 GPT-3 生成 512 条艺术 caption 加 AVA 线性探针的美学评测。

审稿人核对三条强 claim：

- "多样性大幅领先 GLIDE"。<span data-fact="paper">Table 1：扩散先验的 unCLIP 在多样性上 70.5%±2.8% 胜过 GLIDE，Figure 10 显示 GLIDE 即使把 guidance 降到 2.0 换到接近的真实感，多样性仍不如 unCLIP；Figure 11 显示 guidance 上升时 GLIDE 的 FID 恶化远大于 unCLIP。</span>三条证据互相支持，成立。
- "真实感与 GLIDE 相当"。<span data-fact="paper">Table 1 真实感胜率 48.9%±3.1%，caption 相似度 45.3%±3.0%。</span>"相当"在统计上成立，但两项都略低于 50%，摘要里"真实感损失极小"的说法对 caption 相似度偏乐观。
- "扩散先验优于自回归先验"。<span data-fact="paper">论文说在可比模型大小和更少训练算力下，第 5.2、5.4、5.5 节的所有对比里扩散先验都更好。</span>但论文没有给出两者的参数量和训练 FLOPs 对照表，"更省算力"只能定性接受。

```chart
{ "type": "bars", "title": "先验有多重要：三种文本条件方式的 FID", "x": { "label": "解码器的条件方式" }, "y": { "label": "FID（越低越好）", "domain": [0, 20] }, "series": [
  { "name": "FID", "points": [["文本嵌入直喂", 16.55], ["文本嵌入解码器", 9.16], ["完整 unCLIP 栈", 7.99]], "color": "kokikuchinashi" }
], "caption": "左：把 CLIP 文本嵌入当图像嵌入零样本喂给 unCLIP 解码器；中：只用 CLIP 文本嵌入训练的小解码器；右：扩散先验 + 解码器。数据来自论文第 5.1 节，三者都是小规模模型并在 guidance scale 上做了扫描。有先验的栈比直接把文本嵌入当图像嵌入好 8.56 分。" }
```

看左边的柱子：CLIP 文本嵌入直接喂给解码器也能出图，这说明先验在结构上不是必需的；但它比完整栈差一倍。人评也一致，<span data-fact="paper">真实感和 caption 相似度上分别有 57.0%±3.1% 和 53.1%±3.1% 的人偏好完整栈。</span>

## 6. 多个改进中哪个最有效

论文给出的最直接消融是先验类型的选择和先验的有无。

- **扩散先验 vs 自回归先验**。<span data-fact="paper">Table 1 人评三项指标扩散先验全面高于自回归先验；Table 2 FID 10.39 对 10.63。</span>差距不大，但扩散先验在更少算力下达到，论文的结论是选扩散。

```chart
{ "type": "bars", "title": "unCLIP 相对 GLIDE 的人评胜率：自回归先验 vs 扩散先验", "x": { "label": "评价维度" }, "y": { "label": "unCLIP 胜过 GLIDE 的比例 (%)", "domain": [0, 100] }, "series": [
  { "name": "unCLIP（自回归先验）", "points": [["真实感", 47.1], ["caption 相似度", 41.1], ["多样性", 62.6]], "color": "usugaki" },
  { "name": "unCLIP（扩散先验）", "points": [["真实感", 48.9], ["caption 相似度", 45.3], ["多样性", 70.5]], "color": "kokikuchinashi" }
], "marks": [ { "type": "hline", "y": 50, "label": "50% 即无差别" } ], "caption": "数据来自论文 Table 1，95% 置信区间约 ±3。先验类型在多样性和 caption 相似度上各有约 4 到 8 个点的差别。" }
```

- **有没有先验**。上面那张图已给出：去掉先验直接喂文本嵌入，FID 从 7.99 退到 16.55，这是全文最大的单项差距。<span data-fact="infer">据此推断，本文最有效的改进是"显式生成图像表示"这一结构性决定，而不是某个模块；解码器保留文本通路对变量绑定的帮助，论文自己说"little help"。</span>
- **guidance 加在哪**。<span data-fact="paper">Figure 9 显示固定先验采样的隐向量、只调解码器 guidance，样本画质提升而内容不变；Figure 13 显示引导解码器提升美学评分且 Recall 不降；论文还发现引导先验会损害结果，所以只引导解码器。</span>

```chart
{ "type": "bars", "title": "MS-COCO 256×256 零样本 FID", "x": { "label": "模型" }, "y": { "label": "FID（越低越好）", "domain": [0, 32] }, "series": [
  { "name": "零样本 FID", "points": [["DALL·E", 28], ["GLIDE", 12.24], ["Make-A-Scene", 11.84], ["unCLIP AR先验", 10.63], ["unCLIP 扩散先验", 10.39]], "color": "kokikuchinashi" },
  { "name": "在 COCO 上训练的参照（LAFITE）", "points": [["LAFITE", 8.12]], "color": "midori" }
], "caption": "数据来自论文 Table 2，DALL·E 一项原文记作约 28。unCLIP 用解码器 guidance scale 1.25。" }
```

看右两根柱子和 LAFITE：零样本最好成绩 10.39 与在 COCO 上训练的 8.12 还差 2.3 分，<span data-fact="paper">而 XMC-GAN、LAFITE、Make-A-Scene 在 COCO 训练集上训练的成绩（9.33、8.12、7.55）论文也一并列出。</span>论文摘要里没有把"超过 COCO 上训练的模型"作为 claim，这一点是诚实的。

## 7. 不足与开放问题

论文自述的局限：

- **属性绑定比 GLIDE 差**。<span data-fact="paper">"a red cube on top of a blue cube"这类需要把两个物体绑定到两个属性的 prompt，unCLIP 比 GLIDE 更容易出错。论文的解释是 CLIP 嵌入本身不显式绑定属性与物体，Figure 15 的重建就把颜色和物体混了，相对大小也不可靠。</span>
- **文字渲染差**。<span data-fact="paper">Figure 16 的"A sign that says deep learning"生成不连贯。论文推测 CLIP 嵌入不精确编码拼写，BPE 编码又让模型看不到 caption 里词的拼写，模型必须在训练图像里见过每个 token 的书写才能学会渲染。</span>
- **复杂场景细节不足**。<span data-fact="paper">Figure 17 的时代广场样本细节很少，论文归因于 64×64 基础分辨率再上采样的解码器层级，提高基础分辨率能缓解但代价是训练和推理算力。</span>

![Figure 14：同一 prompt「a red cube on top of a blue cube」下 unCLIP（左）与 GLIDE（右）的样本（来自论文原文）](./images/binding.jpg)

看左右两边的差别：GLIDE 更常把红色和蓝色放到正确的方块上，unCLIP 更多混淆。这不是解码器的问题，Figure 15 说明连重建都会混，问题出在嵌入本身。

![Figure 17：unCLIP 对复杂场景的样本细节偏少，上为"绿色草地上湖边玩耍的狗"，下为"时代广场"（来自论文原文）](./images/details.jpg)

![Figure 16：prompt「A sign that says deep learning」的样本，文字不连贯（来自论文原文）](./images/text_rendering.jpg)

审稿人视角的额外质疑：

1. **属性绑定的代价被结构化了**。文本通路是论文为补救绑定问题留下的，但它被证明几乎没用；这意味着只要中间表示是单个 CLIP 向量，绑定问题就不可能靠后端修好。<span data-fact="prior">后来把文本 token 直接送进扩散模型 cross-attention 的路线（如 Imagen、Stable Diffusion）在这类 prompt 上更稳，这与本文的结论一致。</span>
2. **"多样性领先"的度量偏向本文方法**。多样性人评比较的是同一 caption 下 4×4 网格，unCLIP 的多样性来自先验采样的随机性；而 Figure 13 的美学评测用 GPT-3 生成 caption、AVA 训练探针，两者都不是人工评价。
3. **算力对比缺少数字**。"扩散先验更省算力"是选型的核心依据，但论文没有给出两种先验的训练 FLOPs 或墙钟时间。
4. **先验只建模一个向量**。1024 维的单向量要装下整张图的语义，文字、计数、空间关系这类信息天然容易丢；自回归先验的 PCA 分析（319 个主成分保住几乎全部信息）反过来也说明 CLIP 表示的有效维度不高。
5. **只有预印本，代码未开源**。论文没有经过同行评审，模型与训练细节之外的超参只在附录 Table 3 给出，复现只能依赖非官方实现。
6. **风险**。<span data-fact="paper">论文承认 unCLIP 相比 GLIDE 提升了风险面：输出更难被识别为 AI 生成，架构变化对偏见学习的影响也需更多研究，具体部署要结合训练数据、防护栏、开放对象评估。</span>

## 参考

- Ramesh et al., 2022, Hierarchical Text-Conditional Image Generation with CLIP Latents, arXiv 2204.06125
- Radford et al., 2021, Learning Transferable Visual Models From Natural Language Supervision (CLIP)
- Nichol et al., 2022, GLIDE: Towards Photorealistic Image Generation and Editing with Text-Guided Diffusion Models
- Dhariwal & Nichol, 2021, Diffusion Models Beat GANs on Image Synthesis (ADM)
- Ramesh et al., 2021, Zero-Shot Text-to-Image Generation（DALL·E，见本站 [dalle-2021](/a/dalle-2021)）
