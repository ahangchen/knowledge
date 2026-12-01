---
title: "GLIDE：把 classifier-free guidance 接到文本条件扩散模型上"
slug: glide-2021
parent: text-to-image
link: https://arxiv.org/abs/2112.10741
venue: ICML 2022
date: 2026-12-01
authors: Alex Nichol, Prafulla Dhariwal, Aditya Ramesh（共同一作）, Pranav Shyam, Pamela Mishkin, Bob McGrew, Ilya Sutskever, Mark Chen（OpenAI）
tags: [文生图, 扩散模型, classifier-free guidance, CLIP guidance, 图像修复, 文本编辑]
summary: "GLIDE 是一个 35 亿参数的文本条件扩散模型：64×64 基础模型加 15 亿参数上采样到 256，文本经 Transformer 编码后注入 ADM 的每一层注意力。人评里它的样本胜过 DALL·E：真实感 87%（DALL·E 还带 CLIP 重排）、caption 相似度 69%。最关键的结论是 classifier-free guidance 在人评上全面胜过 CLIP guidance（Elo 82.7 对 −73.2），且 guidance 带来的提升大于把模型放大约 10 倍。最大疑点是 CLIP 分数与人的判断相反，论文只给出"对抗样本"的猜测没有验证；对反常组合（八条腿的猫、三角轮子的车）经常失败。"
---

## 论文信息

- **论文地址**：<https://arxiv.org/abs/2112.10741>（ICML 2022，PMLR 162:16755–16766）
- **代码地址**：[GitHub · openai/glide-text2im](https://github.com/openai/glide-text2im)。<span data-fact="paper">放出的不是论文主实验的 35 亿模型，而是在过滤后数据集上训练的小模型 GLIDE (filtered)（3 亿参数）加一个带噪声的 ViT-B CLIP，主模型因 deepfake 与虚假信息风险未发布。</span>
- **项目主页**：未单独提供；论文未给出博客或项目页，官方入口只有 arXiv 与 GitHub 仓库
- **作者与机构**：Alex Nichol、Prafulla Dhariwal、Aditya Ramesh（三人共同一作）、Pranav Shyam、Pamela Mishkin、Bob McGrew、Ilya Sutskever、Mark Chen，全部来自 OpenAI（美国旧金山）。<span data-fact="prior">OpenAI 是 2015 年成立的人工智能研究公司；Nichol 与 Dhariwal 是 ADM（Diffusion Models Beat GANs）与改进 DDPM 的作者，Ramesh 是 DALL·E 的一作，本文相当于把 ADM 的 guided diffusion 与 DALL·E 的文本条件两条线合并。</span>

> **审稿人速览**：这篇论文做的事情很直接：把已经在类别条件图像生成上拿到 SOTA 的 guided diffusion 拿来做文生图，并且比较两种引导方式——外挂 CLIP 的 classifier guidance 和模型自带的 classifier-free guidance。最关键的数字：35 亿参数，训练算力与 DALL·E 相当、参数只有它的不到三分之一；人评真实感胜 DALL·E 87%、caption 相似度 69%，且不用重排；MS-COCO 零样本 FID 12.24。最大的疑点：CLIP 分数说 CLIP guidance 更好，人评说 classifier-free 更好，论文用"CLIP guidance 在找 CLIP 的对抗样本"来解释，但没有任何实验直接验证这个解释。

## 1. Research Problem

论文要解决的问题是：怎样让文本条件的图像生成既达到无条件扩散模型那样的照片级真实感，又保持对自由文本提示的响应。

背景是两条线各有短板。

**文生图线**。<span data-fact="paper">此前的文本条件模型（AttnGAN、DM-GAN、DF-GAN、DALL·E、XMC-GAN 等）已经能把不相关的物体按语义合理的方式组合起来，但还不能生成捕捉 prompt 全部细节的照片级图像。</span>

**无条件 / 类别条件线**。<span data-fact="paper">BigGAN、StyleGAN、StyleGAN2、VQ-VAE-2 能生成照片级图像，有时真实到人眼分不出来；扩散模型（DDPM、ADM）在多个图像生成基准上拿到 SOTA。Dhariwal & Nichol (2021) 用 classifier guidance 让扩散模型条件于类别标签，Ho & Salimans (2021) 用 classifier-free guidance 达到类似效果且不需要单独训练分类器。</span>局限是这些模型只条件于类别标签，接不了自由文本。

论文把两条线接起来，并顺手回答一个对后来影响很大的问题：<span data-fact="paper">对文本条件来说，是用外挂的 CLIP 做引导，还是让模型自己给自己引导？</span>答案（classifier-free 更好）直接决定了之后 Imagen、Stable Diffusion、DALL·E 2 这些系统都用 classifier-free guidance。

## 2. Prior Work

**文本条件 GAN**。<span data-fact="paper">Xu et al. (2017)、Zhu et al. (2019)、Tao et al. (2020)、Zhang et al. (2021)、Ye et al. (2021) 在公开的 caption 数据集上训练文本条件 GAN。</span>XMC-GAN 把 COCO FID 做到 9.33，但仍是 GAN 的隐空间，样本细节与真实感有上限。

**离散自回归**。<span data-fact="paper">Ramesh et al. (2021) 的 DALL·E 在 VQ-VAE 的离散潜码上训练自回归模型；同期 Gu et al. (2021) 在离散潜码上训练离散扩散模型。</span>局限是 32×32 的 token 网格丢高频细节，且 DALL·E 展示的样本都经过 512 选 1 的 CLIP 重排。

**扩散模型做图像修复**。<span data-fact="paper">Sohl-Dickstein et al. (2015)、Song et al. (2020b)、Meng et al. (2021) 都没有为修复任务显式训练模型，而是在采样时每一步把已知区域替换成 $q(x_t\mid x_0)$ 的样本；Saharia et al. (2021a) 发现直接在修复任务上训练能让边界没有伪影。</span>

**CLIP 引导生成**。<span data-fact="paper">Galatolo et al. (2021)、Patashnik et al. (2021)、Murdock (2021)、Gal et al. (2021) 用 CLIP 引导 GAN；Crowson (2021a,b) 在线上社区用未加噪声的公开 CLIP 引导扩散模型，做出了早期结果。</span>局限是这些工作都没用带噪声的 CLIP，因此通常依赖数据增强和感知损失。论文与它们的区别是：显式训练" noised CLIP"，并把它与 classifier-free 做正面对比。

## 3. Core Intuition

核心直觉一句话：扩散模型每一步都在预测"这张带噪图里加了什么噪声"，如果模型既学过"看文本去噪"也学过"不看文本去噪"，那么两个预测之差就是"文本想要的方向"，沿着它多走一点，图像就更贴合文本。

这个方向有多可靠？<span data-fact="paper">Ho & Salimans (2021) 指出这等价于一个隐式分类器 $p^{i}(x_t\mid c)\propto p(x_t\mid c)/p(x_t)$ 的梯度，而它的梯度可以写成两个真实 score 之差。</span>换句话说，classifier-free guidance 不需要额外训练任何模型，条件信息是什么都行，文本这种难以用分类器预测的目标尤其合适。

外挂 CLIP 的方案则是老式的 classifier guidance：<span data-fact="paper">用 CLIP 图像编码器与文本编码器的点积 $f(x_t)\cdot g(c)$ 代替分类器的对数概率，沿其对 $x_t$ 的梯度扰动反向过程的均值。</span>关键细节是 CLIP 必须在带噪图像上训练过（noised CLIP），否则采样中间的模糊图像对它是分布外输入，梯度不可靠。

```chart
{ "type": "flow", "title": "GLIDE 的生成流程", "nodes": [
  { "id": "cap", "label": "caption", "sub": "训练时 20% 置空", "col": 0 },
  { "id": "tx", "label": "文本 Transformer", "sub": "24 块，宽 2048", "col": 1 },
  { "id": "adm", "label": "ADM 去噪 64²", "sub": "文本 token 拼进每层注意力", "color": "kokikuchinashi", "col": 2 },
  { "id": "cfg", "label": "无分类器引导", "sub": "classifier-free, scale 3.0", "color": "kokikuchinashi", "col": 3 },
  { "id": "up", "label": "扩散上采样到 256", "sub": "15 亿参数，27 步", "col": 4 }
], "edges": [["cap","tx"],["tx","adm"],["adm","cfg"],["cfg","up"]], "caption": "按论文第 4 节整理。橙色标出本文的两个关键点：文本注入 ADM 的方式，以及采样阶段的 classifier-free guidance。" }
```

看第一格的"20% 置空"：这是 classifier-free guidance 能成立的前提，模型必须在训练中见过没有文本的情况，才能在采样时给出"不看文本"的预测。

## 4. Method

### 4.1 文本条件扩散模型

<span data-fact="paper">模型沿用 ADM（Dhariwal & Nichol, 2021）的 U-Net 架构，对每个带噪图像 $x_t$ 和 caption $c$ 预测 $p(x_{t-1}\mid x_t,c)$。</span>训练目标是标准的 $\epsilon$-预测：

$$L_{\text{simple}}=\mathbb{E}_{t,\,x_0,\,\epsilon}\big[\lVert\epsilon-\epsilon_{\theta}(x_t,t,c)\rVert^{2}\big]$$

逐符号看：$x_0$ 是真实图像，$t$ 是扩散步，$\epsilon\sim\mathcal{N}(0,\mathbf{I})$ 是加到图像上的噪声，$x_t$ 是加噪结果，$\epsilon_{\theta}$ 是带文本条件的去噪网络，$\lVert\cdot\rVert^2$ 是平方范数，$\mathbb{E}$ 是对 $t$、$x_0$、$\epsilon$ 的期望。直觉：让网络学会从带噪图里把噪声认出来；方差 $\Sigma_{\theta}$ 采用 Nichol & Dhariwal (2021) 的学习方案，以减少采样步数。

**文本注入的两条路**。<span data-fact="paper">caption 先编码成 $K$ 个 token，送入 Transformer；输出的最后一个 token 的嵌入代替 ADM 中的类别嵌入，最后一层的 $K$ 个特征则分别投影到 ADM 每一层注意力的维度，拼接到注意力上下文后面。</span>也就是"全局走类别嵌入，局部走注意力"。

**规模与训练**。<span data-fact="paper">基础模型在 64×64 上训练，视觉部分沿用 ImageNet 64×64 模型架构但把宽度加到 512 通道，约 23 亿参数；文本 Transformer 是 24 个残差块、宽 2048，约 12 亿参数，合计约 35 亿。数据与 DALL·E 相同。上采样模型 15 亿参数，文本编码器宽度 1024，基础通道 384。基础模型训 250 万步、batch 2048；上采样模型 160 万步、batch 512；16 位精度训练稳定，总训练算力与 DALL·E 大致相同。</span>

### 4.2 两种引导

**classifier-free guidance**。<span data-fact="paper">预训练之后微调基础模型，训练方式与预训练完全一样，只是 20% 的文本 token 序列被替换成空序列。</span>采样时

$$\hat{\epsilon}_{\theta}(x_t\mid c)=\epsilon_{\theta}(x_t\mid\emptyset)+s\cdot\big(\epsilon_{\theta}(x_t\mid c)-\epsilon_{\theta}(x_t\mid\emptyset)\big)$$

逐符号看：$\emptyset$ 表示空文本；$\epsilon_{\theta}(x_t\mid\emptyset)$ 是不看文本的预测，$\epsilon_{\theta}(x_t\mid c)$ 是看文本的预测；两者之差是文本方向；$s\geq 1$ 是引导强度，$s=1$ 退化为普通条件采样。直觉：从"无条件"出发，沿"有条件减无条件"的方向外推。

**CLIP guidance**。<span data-fact="paper">把 ADM 的 classifier guidance 里的分类器换成 CLIP：$\hat{\mu}_{\theta}(x_t\mid c)=\mu_{\theta}(x_t\mid c)+s\cdot\Sigma_{\theta}(x_t\mid c)\nabla_{x_t}\big(f(x_t)\cdot g(c)\big)$，其中 $f$、$g$ 是 CLIP 的图像、文本编码器。</span>逐符号看：$\mu_{\theta}$、$\Sigma_{\theta}$ 是反向过程的高斯均值与协方差；点积是图文相似度；$\nabla_{x_t}$ 是对带噪图像求梯度，即"图像往哪个方向变一点会更像这句 caption"；$s$ 仍是引导强度。

**noised CLIP**。<span data-fact="paper">CLIP 的图像编码器接收带噪图像 $x_t$ 和时间步 $t$，其余目标与原 CLIP 相同；在 64×64 上用与基础模型相同的噪声调度训练。</span>附录 D 给出一个很干净的对照：<span data-fact="paper">用 noised ViT-B CLIP 引导 ImageNet 64×64 模型再加扩散上采样，比 Crowson (2021a) 那套需要感知损失和数据增强的公开方案更简单，质量却相当或更好。</span>

### 4.3 图像修复微调

<span data-fact="paper">不显式训练的做法是在采样时每一步把已知区域替换成 $q(x_t\mid x_0)$ 的样本，缺点是模型看不到完整上下文（只看到带噪版本），早期实验偶尔出现边缘伪影。</span>GLIDE 的做法与 Saharia et al. (2021a) 一致：<span data-fact="paper">微调时随机擦除训练样本的区域，把剩余部分连同掩码通道作为额外条件输入；模型增加 4 个输入通道（第二组 RGB 通道加一个掩码通道），新通道的输入权重初始化为零。上采样模型始终拿到完整的低分辨率图，但只拿到高分辨率图的未掩码部分。</span>

### 4.4 一个具体例子走完 Input → Output

caption「a green train is coming down the tracks」。第一步，文本 Transformer 把 caption 编成 $K$ 个 token，最后一个进类别嵌入、全部进每层注意力。第二步，从纯高斯噪声 $x_T$ 出发，在 64×64 上做 250 步（论文展示用 150 步）扩散采样，每步用上式算 $\hat{\epsilon}$，$s=3$。第三步，15 亿参数的上采样模型用 27 步（五段各取 10、10、3、2、2 个均匀间隔的时间步）把图放大到 256×256。输出就是 Figure 5 最后一行那张照片级的绿色火车。换成修复任务：把图的一块区域擦掉，同样的模型补出一块与周围光照、阴影一致的内容（Figure 2）。

![Figure 5：MS-COCO prompt 上的随机样本对比。从上到下依次是真实图像、XMC-GAN、DALL·E（温度 0.85，CLIP 重排 256 选 1）、GLIDE（CLIP guidance，scale 2.0）、GLIDE（classifier-free guidance，scale 3.0）；GLIDE 不做任何重排和挑选（来自论文原文）](./images/coco_comparison.jpg)

看第三行和最后一行：DALL·E 是 256 选 1 后的结果，仍然偏糊；GLIDE 是随机样本，纹理、光影更接近第一行的真实图像。

## 5. 相比其他工作的增量

**方法层面**：（1）较早把 guided diffusion 推到文本条件、35 亿参数规模的工作；（2）文本 token 拼接到 ADM 每层注意力上下文的注入方式，被后来 unCLIP 的解码器直接继承；（3）在同一个模型上正面对比 CLIP guidance 与 classifier-free guidance，用人评裁决；（4）显式微调做文本条件修复，支持迭代式场景构建（Figure 3）和配合 SDEdit 做草图到图像编辑（Figure 4）。

**实验层面**：MS-COCO 上的 Precision/Recall、IS/FID、CLIP score/FID 三条权衡曲线；引导强度的人评扫描；与 DALL·E 在三种重排设置、两个温度下的人评；安全性研究（过滤数据训练的小模型、红队测试、偏见探针）。

审稿人核对三条强 claim：

- "人评胜过 DALL·E 87% / 69%"。<span data-fact="paper">这是 DALL·E 带 CLIP 重排、温度 1.0 的设置（Table 3 第二行）；DALL·E 不重排时是 91% / 83%。</span>成立，而且是在 DALL·E 多花大量测试期算力、GLIDE 不重排的条件下。

- "classifier-free guidance 更好"。<span data-fact="paper">Table 1 Elo：真实感 −88.6（无引导）、−73.2（CLIP guidance）、82.7（classifier-free）；caption 相似度 −106.2、29.3、110.9。</span>两项都是 classifier-free 大幅领先。

- "FID 有竞争力"。<span data-fact="paper">Table 2：GLIDE 12.24，从未在 COCO 上训练；在 COCO 上训练的 XMC-GAN 9.33、LAFITE 8.12。</span>"有竞争力"成立，"零样本"成立，但没有超过在 COCO 上训练的模型。

```chart
{ "type": "bars", "title": "人评 Elo：无引导 vs CLIP guidance vs classifier-free guidance", "x": { "label": "采样方式" }, "y": { "label": "Elo 分数", "domain": [-150, 150] }, "series": [
  { "name": "真实感", "points": [["无引导", -88.6], ["CLIP guidance", -73.2], ["classifier-free", 82.7]], "color": "kokikuchinashi" },
  { "name": "caption 相似度", "points": [["无引导", -106.2], ["CLIP guidance", 29.3], ["classifier-free", 110.9]], "color": "midori" }
], "marks": [ { "type": "hline", "y": 0 } ], "caption": "数据来自论文 Table 1，MS-COCO 验证 prompt、256×256；classifier-free 用 scale 3.0，CLIP guidance 用 scale 2.0。平局各记半胜。" }
```

看中间和右边的柱子：CLIP guidance 在真实感上仍是负分，classifier-free 在两项上都是最高的正分。

## 6. 多个改进中哪个最有效

论文给出两组可直接回答这个问题的实验。

**guidance vs 规模**（附录 C）。论文用同样超参在完整数据上另训了一个 3 亿参数模型：

```chart
{ "type": "bars", "title": "人评 Elo：把模型放大 10 倍 vs 加 classifier-free guidance", "x": { "label": "模型与引导强度" }, "y": { "label": "Elo 分数", "domain": [-200, 200] }, "series": [
  { "name": "真实感", "points": [["300M，无引导", -131.8], ["300M，scale 4.0", 28.2], ["3.5B，无引导", -23.9], ["3.5B，scale 3.0", 133.0]], "color": "kokikuchinashi" },
  { "name": "caption 相似度", "points": [["300M，无引导", -136.4], ["300M，scale 4.0", 70.9], ["3.5B，无引导", -27.1], ["3.5B，scale 3.0", 140.5]], "color": "midori" }
], "marks": [ { "type": "hline", "y": 0 } ], "caption": "数据来自论文附录 Table 4。" }
```

看左边两根与中间两根：<span data-fact="paper">3 亿模型加上 guidance 的 Elo 提升比把模型放大约 10 倍更大。</span>这是本文对后续工作最实用的一条结论：先把 guidance 调对，再考虑加参数。

**guidance 的取舍**。<span data-fact="paper">Figure 6 显示两种 guidance 增大时，IS/FID 和 Precision/Recall 都呈现清晰的质量—多样性权衡，classifier-free 在这两组曲线上（几乎）帕累托最优；但在 CLIP score/FID 曲线上趋势相反，CLIP guidance 能把 CLIP 分数抬得更高。</span>

![Figure 17：同一 prompt「a stained glass window of a panda eating bamboo」的 4×4 随机样本。左：DALL·E（温度 0.85，512 选 16 重排）；中：GLIDE classifier-free guidance（scale 3.0）；右：GLIDE CLIP guidance（scale 2.0）。GLIDE 不做重排（来自论文原文）](./images/guidance_grids.jpg)

看三块网格的差别：DALL·E 是 512 张里挑出的 16 张，偏糊；GLIDE 的两块都是随机样本。中块（classifier-free）与右块（CLIP guidance）在这个 prompt 上差距不大，这与 Table 1 里两者真实感 Elo 相差约 156 分形成对照，说明单个 prompt 的网格不足以判断哪种引导更好。

**CLIP 分数与人的判断相反怎么解释**。<span data-fact="paper">论文的假设是 CLIP guidance 在找评测用 CLIP 模型的对抗样本，而不是真的更贴合 prompt；为验证，论文用人评来裁决，结论是人不同意 CLIP 分数。</span>注意这里的"验证"只是换了一个评测，并没有直接检验对抗样本假设。

```chart
{ "type": "bars", "title": "MS-COCO 256×256 FID", "x": { "label": "模型" }, "y": { "label": "FID（越低越好）", "domain": [0, 32] }, "series": [
  { "name": "零样本（未在 COCO 上训练）", "points": [["DALL·E", 28], ["GLIDE（scale 1.5）", 12.24]], "color": "kokikuchinashi" },
  { "name": "在 COCO 训练集上训练", "points": [["XMC-GAN", 9.33], ["LAFITE", 8.12]], "color": "midori" }
], "caption": "数据来自论文 Table 2，3 万条验证 caption 对整个验证集。GLIDE 报告的是 FID 最好的 scale 1.5，而不是人评最好的 scale 3.0。" }
```

看最右两根柱子：零样本 12.24 与在 COCO 上训练的 8.12 还差约 4 分。<span data-fact="paper">剔除与训练集相似的验证图（验证 batch 减少 21%）后 FID 从 12.24 变为 12.89，论文认为大部分可由参考 batch 变小带来的 FID 偏置解释。</span>

## 7. 不足与开放问题

论文自述的局限：

- **反常组合失败**。<span data-fact="paper">对描述高度不寻常物体或场景的 prompt 经常抓不住，Figure 8 给出"八条腿的猫""履带自行车""老鼠追狮子""三角轮子的车"四个例子。</span>
- **采样慢**。<span data-fact="paper">未优化的模型在单张 A100 上采样一张要 15 秒，远慢于一次前向就出图的 GAN。</span>

![Figure 8：GLIDE 的失败案例。从左到右：「八条腿的猫的插画」「用履带代替轮子的自行车」「老鼠追狮子」「三角轮子的汽车」（来自论文原文）](./images/failures.jpg)

看第三张：模型画的是狮子追老鼠。这是训练分布里的常识压过了 prompt，正是后来 unCLIP 论文里"属性绑定"问题的另一种表现。

审稿人视角的额外质疑：

1. **对抗样本假设没有直接证据**。论文只展示了"CLIP 分数高、人评低"，没有分析 CLIP guidance 样本的纹理或做 CLIP 集成评测；这个解释后来被广泛引用，但严格说仍是假设。
2. **与 DALL·E 的比较里温度是手选的**。只测了 1.0 和 0.85 两档，DALL·E 的重排数量 512 与其原论文一致，但 GLIDE 的 scale 也是各自调到最优，双方都用了验证集调参。
3. **主模型未发布，复现受限**。放出的 GLIDE (filtered) 在 3 亿参数、过滤后数据上训练，论文自己在 Figure 9 和 Figure 14 里展示它绑定属性和画常见符号的能力都弱于主模型，所以公开权重无法复现论文的定性结论。
4. **过滤带来新的偏见**。<span data-fact="paper">论文承认仇恨符号分类器只训练了美国常见的两种符号，有很强的美国和西方偏见；「toys for girls」比「toys for boys」生成更多粉色毛绒玩具，「a religious place」倾向教堂，而且 classifier-free guidance 会放大这些偏见。</span>
5. **guidance 与偏见、多样性的耦合没有被量化**。论文指出 guidance 放大偏见，但没有给出随 scale 变化的偏见度量；Figure 6 的多样性指标也只在 64×64 上计算。

## 参考

- Nichol et al., 2022, GLIDE: Towards Photorealistic Image Generation and Editing with Text-Guided Diffusion Models, ICML 2022
- Dhariwal & Nichol, 2021, Diffusion Models Beat GANs on Image Synthesis (ADM)
- Ho & Salimans, 2021, Classifier-Free Diffusion Guidance
- Radford et al., 2021, Learning Transferable Visual Models From Natural Language Supervision（CLIP，见本站 [clip-2021](/a/clip-2021)）
- Ramesh et al., 2021, Zero-Shot Text-to-Image Generation（DALL·E，见本站 [dalle-2021](/a/dalle-2021)）
- Ramesh et al., 2022, Hierarchical Text-Conditional Image Generation with CLIP Latents（unCLIP，见本站 [unclip-2022](/a/unclip-2022)）
