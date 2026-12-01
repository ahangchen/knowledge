---
title: "DALL·E：把文生图做成一条 120 亿参数的自回归序列"
slug: dalle-2021
parent: text-to-image
link: https://arxiv.org/abs/2102.12092
venue: ICML 2021
date: 2026-12-01
authors: Aditya Ramesh, Mikhail Pavlov, Gabriel Goh, Scott Gray, Chelsea Voss, Alec Radford, Mark Chen, Ilya Sutskever（OpenAI）
tags: [文生图, 自回归Transformer, dVAE, zero-shot, CLIP重排]
summary: "DALL·E 用 dVAE 把 256×256 图像压成 32×32 个离散 token，再和文本 token 拼成一条流交给 120 亿参数的 Transformer 自回归建模，在 2.5 亿图文对上训练。零样本在 MS-COCO 上被人评价为比在 COCO 上训练过的 DF-GAN 更真实 90%、更贴合 caption 93%。最大疑点是重排依赖 512 选 1，且 CUB 这类专门数据集上 FID 落后近 40 点。"
---

## 论文信息

- **论文地址**：<https://arxiv.org/abs/2102.12092>（ICML 2021，PMLR 139:8821–8831）
- **代码地址**：[GitHub · openai/DALL-E](https://github.com/openai/DALL-E)。<span data-fact="paper">仓库自述只放出 dVAE 的 PyTorch 包，"用来从文本生成图像的 Transformer 不在本次代码发布之内"</span>，即 120 亿参数的先验模型没有开源
- **项目主页**：未单独提供；发布时的官方博客是 [DALL·E: Creating Images from Text](https://openai.com/index/dall-e/)（2021-01-05，与 CLIP 同日发布，是博客不是项目主页）
- **作者与机构**：Aditya Ramesh、Mikhail Pavlov、Gabriel Goh、Scott Gray、Chelsea Voss、Alec Radford、Mark Chen、Ilya Sutskever，全部来自 OpenAI（美国旧金山）。<span data-fact="prior">OpenAI 是 2015 年成立的人工智能研究公司，GPT 系列语言模型、CLIP、DALL·E 系列文生图模型都出自其手，本文一作 Aditya Ramesh 也是一年后 DALL·E 2 的一作。</span>

> **审稿人速览**：这篇论文的赌注是"文生图缺的不是更好的归纳偏置，而是数据和模型规模"。做法极简：图像离散成 1024 个 token，和文本拼成一条序列，用 GPT 式自回归建模。最关键的数字：120 亿参数、2.5 亿图文对，零样本在 MS-COCO 上被人评价为比专门训练过的 DF-GAN 更真实（90%）、更贴合 caption（93%）。最大的疑点：所有展示结果都是 512 个样本里由 CLIP 重排选出的最好的一个，单次采样质量未知；在 CUB 鸟类数据集上 FID 落后此前最好方法近 40 点。

## 1. Research Problem

文生图要解决的问题是：给一句自然语言描述，生成一张与之相符的图像。<span data-fact="paper">论文开篇把这条线的起点定在 Mansimov et al. (2015) 用 DRAW 做 caption 条件生成，之后 Reed et al. (2016b) 换成 GAN 提升了保真度，再往后是 multi-scale 生成器、注意力机制、辅助损失、额外的条件信息（物体框、关键点、用户注意力）等一连串改进。</span>到 2020 年，这条 GAN 路线的样本仍然有物体扭曲、物体位置不合逻辑、前景背景拼接不自然等严重伪影。

论文对现状的诊断有两层。

第一层是建模假设太重。<span data-fact="paper">此前的方法都在"找一个更好的建模假设以便在固定数据集上训练"，这些假设包括复杂的架构、辅助损失、以及训练时额外提供的物体部件标签或分割掩码。</span>每加一种先验知识，模型就更依赖对应格式的标注数据，也更难扩展到没见过的描述。

第二层是规模太小。<span data-fact="paper">文生图通常只在 MS-COCO 和 CUB-200 这类相对小的数据集上训练和评测，而同一时期，当算力、模型大小和数据一起放大时，自回归 Transformer 在文本（GPT 系列）、图像（iGPT）、音频（Jukebox）上都拿到了很强的结果。</span>论文于是提出一个直接的问题：数据集大小和模型大小是不是当前方法的限制因素？

解决这个问题的价值在于：如果"规模 + 简单目标"在文生图上也成立，那么一个模型就能同时覆盖文生图、图像补全、风格迁移、图生图翻译等一串任务，而不用为每个任务单独设计架构。论文最后展示的零样本图生图能力正是这个价值的直接证据。

## 2. Prior Work

此前的路线可以按"用什么模型、需要什么额外信息"分成三类。

**GAN 路线**。<span data-fact="paper">AttnGAN（Xu et al., 2018）、DM-GAN（Zhu et al., 2019）、DF-GAN（Tao et al., 2020）是 MS-COCO 上 FID 和 IS 最好的一批方法，其中 DF-GAN 报告了当时的最好成绩。</span>它们的机制是在 COCO 训练集上学习一个从文本嵌入到像素的条件分布，训练集只有约 8 万张图、每张 5 条 caption。局限是机制层面的：模型只在 COCO 描述的对象组合和措辞上学过条件生成，遇到训练集外的概念组合没有依据，这正是论文摘要里"zero-shot 下与领域专用模型竞争"想对比的对手。

**能量模型 / 预训练模型路线**。<span data-fact="paper">Nguyen et al. (2017) 提出基于能量的条件生成框架，可以接入预训练判别模型，在 COCO 的 captioning 模型上做文生图；Cho et al. (2020) 则优化预训练跨模态 masked language model 的输入。</span>这类方法不需要从头训练生成器，但每次生成都是一次优化过程，并且沿用判别模型的归纳偏置，样本保真度的提升空间有限。

**大规模自回归路线**。<span data-fact="prior">VQ-VAE（van den Oord et al., 2017）和 VQ-VAE-2（Razavi et al., 2019）证明了"先把图像离散成 token，再用自回归模型建模 token 序列"这条路可行，iGPT（Chen et al., 2020）则直接在像素序列上做自回归预训练。</span>这些工作都在类别条件或无条件设定下做，没有人把它放到"文本 + 图像联合序列"上、在互联网规模的数据上训练。

论文相对它们的增量是把"图像 token 序列"和"文本 token 序列"拼成一条流，用一个模型、一个目标函数同时建模两者，并且把这个想法推到 120 亿参数和 2.5 亿图文对。

## 3. Core Intuition

核心直觉一句话：图像和文字都是 token 序列，GPT 能学会"文字接龙"，就有理由学会"看完文字接着画图"。

但直接拿像素当 token 走不通。<span data-fact="paper">一张 256×256 的 RGB 图像是 196,608 个像素通道，作为上下文长度内存吃不消；更关键的是似然目标会优先拟合像素之间的短程依赖，模型容量大量花在高频细节上，而不是让物体"可辨认"的低频结构上。</span>

论文的解法是把问题拆成两级：先用一个离散 VAE（dVAE）把图像压成 32×32 = 1024 个 token，每个 token 有 8192 种取值，这一步把 Transformer 的上下文长度缩小 192 倍；然后让 Transformer 在这个粗粒度的 token 网格上自回归。高频细节交给 dVAE 解码器负责，Transformer 的容量全部留给"图里有什么、在哪、什么关系"。

```chart
{ "type": "flow", "title": "把图像变成 token，再和文字拼成一条流", "nodes": [
  { "id": "img", "label": "256×256 RGB", "sub": "196,608 个像素通道", "col": 0 },
  { "id": "dvae", "label": "dVAE 编码器", "sub": "下采样 8 倍", "col": 1 },
  { "id": "tok", "label": "32×32 token", "sub": "每个 token 8192 种取值", "color": "kokikuchinashi", "col": 2 },
  { "id": "cat", "label": "拼上文本 token", "sub": "≤256 个 BPE token", "col": 3 },
  { "id": "tr", "label": "自回归建模", "sub": "12B 参数 Transformer", "color": "kokikuchinashi", "col": 4 }
], "edges": [["img","dvae"],["dvae","tok"],["tok","cat"],["cat","tr"]], "caption": "按论文第 2 节整理。橙色标出本文的两个关键选择：图像离散成 1024 个 token，以及文本和图像作为一条流联合建模。" }
```

看第二格到第三格：一张图从 196,608 个数变成 1024 个符号，每个符号是一个视觉词。后面 Transformer 要学的只是"这 1024 个视觉词接在文字后面应该怎么排"。

## 4. Method

### 4.1 整体 Pipeline 与目标函数

训练分两个阶段，目标是最大化图像 $x$、caption $y$ 和图像 token $z$ 联合分布的证据下界（ELB）。论文把联合分布分解为 $p_{\theta,\psi}(x,y,z)=p_{\theta}(x\mid y,z)\,p_{\psi}(y,z)$，得到

$$\ln p_{\theta,\psi}(x,y)\ \geqslant\ \mathbb{E}_{z\sim q_{\phi}(z\mid x)}\big[\ln p_{\theta}(x\mid y,z)-\beta\,D_{\mathrm{KL}}\big(q_{\phi}(y,z\mid x),\,p_{\psi}(y,z)\big)\big]$$

逐符号看：$x$ 是 RGB 图像，$y$ 是 caption，$z$ 是 $32\times 32$ 的图像 token 网格。$q_{\phi}(z\mid x)$ 是 dVAE 编码器给出的、给定图像时每个位置 8192 个 logits 参数化的 categorical 分布（论文假设给定 $z$ 时 $y$ 与 $x$ 条件独立）。$p_{\theta}(x\mid y,z)$ 是 dVAE 解码器在 token 条件下生成 RGB 图像的分布。$p_{\psi}(y,z)$ 是 Transformer 建模的文本与图像 token 联合分布。$D_{\mathrm{KL}}$ 是 KL 散度，$\beta$ 是它的权重，严格来说只有 $\beta=1$ 时才是合法下界，实践中取更大值（附录给出 $\beta=6.6$）。$\mathbb{E}$ 是对编码器采样的期望。

一句话直觉：第一阶段训练 $q_\phi$ 和 $p_\theta$（dVAE），让 token 能重建图像；第二阶段固定 dVAE，训练 $p_\psi$（Transformer）学会文字接图像 token。<span data-fact="paper">论文在 ImageNet 上试过三个参数一起联合优化，没能超过两阶段训练。</span>

```chart
{ "type": "flow", "title": "两阶段训练与推理流程", "nodes": [
  { "id": "s1", "label": "阶段一 dVAE", "sub": "只看图像，学视觉码本", "col": 0 },
  { "id": "s2", "label": "阶段二 Transformer", "sub": "文本 + 1024 图像 token", "color": "kokikuchinashi", "col": 1 },
  { "id": "gen", "label": "采样 512 张", "sub": "温度 1，不降温度", "col": 2 },
  { "id": "clip", "label": "CLIP 打分重排", "sub": "取最高分的样本", "col": 3 },
  { "id": "out", "label": "输出图像", "sub": "dVAE 解码器解码", "col": 4 }
], "edges": [["s1","s2"],["s2","gen"],["gen","clip"],["clip","out"]], "caption": "按论文第 2.6 节整理。橙色标出参数量最大的阶段二；右半边是推理时的重排流程。" }
```

注意第三、四格：所有定量和定性结果都是 512 个候选里由 CLIP 挑出来的，这是读本文数字时必须记住的前提。

### 4.2 阶段一：学习视觉码本

第一阶段只看图像，等价于训练一个 dVAE。$q_\phi$ 是编码器输出的 categorical 分布，离散分布不能用重参数化梯度。VQ-VAE 的做法是 straight-through 估计器加在线聚类，<span data-fact="paper">论文改用 gumbel-softmax 松弛，把对 $q_\phi$ 的期望换成对松弛分布 $q_\phi^{\tau}$ 的期望，温度 $\tau\to 0$ 时松弛变紧；$p_\theta$ 的似然用 log-laplace 分布评估。</span>

训练稳定性上有三个关键细节：<span data-fact="paper">温度和步长都要设计退火日程，$\tau$ 退到 $1/16$ 就足以让松弛后的验证 ELB 追上真实 ELB；松弛附近（编码器末尾、解码器开头）用 $1\times 1$ 卷积缩小感受野，能让松弛更好地泛化到真实 ELB；KL 权重 $\beta=6.6$ 反而带来更好的码本使用率和更小的重建误差，这与通常的权衡相反。</span>

![Figure 1：上排原图，下排 dVAE 重建。编码器把空间分辨率下采样 8 倍，猫毛纹理、店面文字、插画细线这类细节会丢失或变形，但主体特征通常仍可辨认（来自论文原文）](./images/dvae_recon.jpg)

看下排：细节糊了，但"是什么"没丢。论文正是接受这一步的信息损失，把高频细节的建模责任从 Transformer 身上卸掉。

### 4.3 阶段二：120 亿参数的稀疏 Transformer

第二阶段固定 $\phi,\theta$，学 $p_\psi$。关键规格：

- **输入**：caption 小写后 BPE 编码，词表 16,384，最多 256 个 token，训练时 10% BPE dropout；图像 token 由 dVAE 编码器 logits 取 argmax 得到（不加 gumbel 噪声），$32\times 32=1024$ 个，词表 8192。
- **结构**：decoder-only 的 12B 参数稀疏 Transformer（Child et al., 2019），64 层自注意力，$d_{\text{model}}=3968$（Table 1 中 2.8B/5.6B/12B 对应 1920/2688/3968）。每个图像 token 可以注意到所有文本 token。
- **注意力掩码**：文本看文本是标准因果掩码；图像看图像用行、列或卷积三种掩码之一。<span data-fact="paper">论文发现把"文本看文本""图像看文本""图像看图像"三种交互放进同一次注意力运算，比分开做再各自归一化效果更好。</span>
- **损失加权**：文本和图像的交叉熵各自按 batch 内 token 数归一化后，文本乘 $1/8$、图像乘 $7/8$，因为主要关心的是图像建模。
- **填充**：caption 不足 256 个 token 时，每个文本位置学一个独立的 padding token，<span data-fact="paper">初步实验里这会让验证损失更高，但在分布外 caption 上表现更好。</span>

系统层面，论文用 16 位精度训练、每个 resblock 单独的梯度缩放防止下溢，用参数分片和 PowerSGD 低秩梯度压缩解决多机通信瓶颈，<span data-fact="paper">压缩率约 85%，与模型大小无关。</span>

### 4.4 数据与采样

数据：<span data-fact="paper">12B 模型的预实验在 Conceptual Captions（330 万对）上做到 1.2B 参数；正式训练从互联网收集 2.5 亿图文对，规模与 JFT-300M 相当，包含 Conceptual Captions 和过滤后的 YFCC100M，不含 MS-COCO 的 caption，但过滤后的 YFCC100M 里包含了 COCO 验证集约 21% 的图像。</span>论文用 CLIP 的去重流程把重叠图像剔除后重算 FID，结果没有明显变化。

采样：<span data-fact="paper">和 VQ-VAE-2 一样，用预训练的对比模型（即同期发布的 CLIP）给候选样本打分重排，默认 $N=512$，温度 $t=1$ 不降温度。</span>Figure 9(c) 显示重排样本数增加时 FID 和 IS 都在改善，到 32 之后收益递减。

![Figure 6：重排候选数量增加对 MS-COCO caption 的影响（来自论文原文）](./images/reranking.jpg)

看最右与最左的差别：同一 caption 下候选越多，CLIP 越能挑出既真实又贴合描述的样本。这张图也提示，单次采样的质量明显低于论文展示的质量。

### 4.5 一个具体例子走完 Input → Output

caption「the exact same cat on the top as a sketch on the bottom」。输入侧：文本 BPE 编码后接 1024 个图像 token 位置，其中前 $15\times 32$ 行直接填入一张真实猫照片经 dVAE 编码的 token，剩下的行留给模型。Transformer 用因果掩码逐个预测剩余位置的 token：每个位置输出 8192 维 logits，采样得到 token，再喂给下一步。输出侧：完整的 32×32 token 网格经 dVAE 解码成 256×256 图像，上半部分是原图的粗略重建，下半部分是模型补出来的、同一只猫的素描。<span data-fact="paper">这类零样本图生图翻译还能做改颜色、转灰度、上下翻转，以及把猫画在贺卡、邮票、手机壳上等风格迁移；只改动物颜色的变换说明模型具备初步的物体分割能力。</span>

## 5. 相比其他工作的增量

**方法层面**：（1）第一个把"文本 token + 离散图像 token 单流自回归"推到 120 亿参数和 2.5 亿图文对的工作，用规模代替领域专用的建模假设；（2）dVAE 训练用 gumbel-softmax 松弛取代 straight-through，并给出温度退火、$1\times 1$ 卷积、大 $\beta$ 三个稳定训练的细节；（3）一套让 12B 生成模型在 16 位精度下训到收敛的工程方案（逐 resblock 梯度缩放、PowerSGD）。

**实验层面**：零样本与三个 COCO 上的专用模型对比，并做了人评；剔除训练数据与 COCO/CUB 验证集的重叠后重算指标；展示了变量绑定、文字渲染、零样本图生图三类涌现能力。

审稿人核对三条强 claim：

- "零样本下与领域专用模型竞争"。<span data-fact="paper">论文自己的表述是 MS-COCO 上 FID 与最好方法相差 2 分以内，对验证集和样本同时做半径 1 的高斯模糊后 FID 领先约 6 分、模糊半径 ≥2 时 IS 最高。</span>"竞争"成立，但领先依赖模糊预处理，这是论文为补偿 dVAE 丢失高频细节所做的让步，审稿时应看清。
- "被人评价为 90% 更真实、93% 更贴合 caption"。<span data-fact="paper">这是与 DF-GAN 的五选一投票结果（Figure 7 给出 90.0% 和 93.3%）。</span>但 DALL·E 的样本是 512 选 1，DF-GAN 的候选数量论文没有说明是否对等，比较条件并不完全公平。
- "CUB 上也评估了"。<span data-fact="paper">CUB 上与此前最好方法 FID 差近 40 分，论文推测零样本方法在专门分布上不容易占优，建议微调。</span>这条结果诚实但被放在不太显眼的位置，它说明"规模换泛化"在窄分布上并不自动成立。

```chart
{ "type": "bars", "title": "MS-COCO 256×256 零样本 FID：DALL·E 与后来者", "x": { "label": "模型" }, "y": { "label": "FID（越低越好）", "domain": [0, 32] }, "series": [
  { "name": "零样本（未在 COCO 上训练）", "points": [["DALL·E (12B, 512 选 1)", 28], ["GLIDE 3.5B", 12.24], ["unCLIP 扩散先验", 10.39]], "color": "kokikuchinashi" },
  { "name": "在 COCO 训练集上训练", "points": [["XMC-GAN", 9.33], ["LAFITE", 8.12]], "color": "midori" }
], "caption": "数据来自 DALL·E 2 论文 Table 2（Ramesh et al., 2022），DALL·E 一项原文记作约 28；这里引用它是为了把本文放进同一条时间线里横向看。" }
```

看最左和最右两根柱子：一年之内零样本 FID 从约 28 降到 10.39，DALL·E 的贡献是证明零样本路线能进入专用模型的区间，而不是它的绝对分数。

![Figure 3：MS-COCO caption 上的样本对比，本文样本与其他方法的样本并排。本文每个样本都是对比模型从 512 个候选中选出的最佳者，caption 和样本都没有人工挑选（来自论文原文）](./images/coco_comparison.jpg)

看每一行的差别：此前方法的样本里物体形状和前景背景衔接有明显伪影，DALL·E 的样本构图更合理，但细节偏糊，这是 32×32 token 网格的代价。

## 6. 多个改进中哪个最有效

<span data-fact="paper">论文没有做控制变量的消融：没有固定算力下"有 dVAE vs 直接像素"、"单流 vs 分开建模"、"规模 2.8B vs 12B"的对比表。</span>能从论文内部找到的证据有三条：

- **规模是论文自己认定的第一变量**。<span data-fact="paper">结论一节写明"泛化能力随规模提升可能是这个任务进步的有用驱动力"，Table 1 给出 2.8B/5.6B/12B 三档模型的配置，但没有给出三档模型的质量对比。</span>
- **CLIP 重排有明确的边际收益曲线**。<span data-fact="paper">Figure 9(c) 显示重排样本数增加时 FID 与 IS 持续改善，到 32 后收益递减；论文默认用 512。</span>
- **高频细节的损失是可量化的**。<span data-fact="paper">Figure 9(a)(b) 用模糊半径扫描证明，在去掉高频后 DALL·E 的优势才显现，说明 dVAE 的 32×32 压缩是真实质量瓶颈之一。</span>

<span data-fact="infer">据此推断：重排在最终展示质量里的贡献可能不小于 Transformer 本身，因为 512 选 1 相当于用 CLIP 做了一次语言引导搜索；而 32×32 的 token 分辨率是本文与后来扩散模型拉开真实感差距的主要来源。</span><span data-fact="prior">DALL·E 2 的论文把 decoder 的基础分辨率仍设在 64×64，并把属性绑定失败归因于语义嵌入而非 token 分辨率，说明后续工作的判断是"离散自回归先验"比"分辨率"更值得替换。</span>

```chart
{ "type": "bars", "title": "人评：DALL·E 样本胜过 DF-GAN 的比例（MS-COCO caption，五选一投票）", "x": { "label": "评价维度" }, "y": { "label": "DALL·E 胜出的比例 (%)", "domain": [0, 100] }, "series": [
  { "name": "DALL·E 胜出比例", "points": [["更真实", 90.0], ["更贴合 caption", 93.3]], "color": "kokikuchinashi" }
], "marks": [ { "type": "hline", "y": 50, "label": "50% 即无差别" } ], "caption": "数据来自论文 Figure 7。DALL·E 一侧每个样本都是 512 个候选中由 CLIP 选出的最佳者。" }
```

## 7. 不足与开放问题

论文自述的局限：

- **变量绑定不稳定**。<span data-fact="paper">对"穿圣诞毛衣的小刺猬遛狗"这类 prompt，模型有时给两只动物都穿上毛衣，有时画成刺猬遛一只更小的刺猬。</span>
- **窄分布上零样本不占优**。<span data-fact="paper">CUB 上 FID 差近 40 分，论文把微调留作未来工作。</span>
- **高频细节丢失**。<span data-fact="paper">32×32 的重压缩让模型无法产生高频细节，定量指标要在模糊后才领先。</span>

审稿人视角的额外质疑：

1. **512 选 1 降低了数字的可比性**。论文所有展示样本都经过 CLIP 重排，但没有报告 $N=1$ 时的 FID 和人评，读者无法判断单次采样的真实水平；与 DF-GAN 的人评也没有说明对方是否做了同等规模的候选筛选。
2. **训练数据与评测集有 21% 的图像重叠**。论文做了剔除重算，这是加分项，但 dVAE 和 Transformer 都是在重叠数据上训练的，剔除只能修正评测一侧。
3. **"规模是限制因素"缺少规模曲线支撑**。论文提出了假设、训练了三档模型，却没有给出随参数量变化的指标，这个假设的证据更多来自"12B 能做到而小模型没做到"的间接推断。
4. **推理成本没有报告**。120 亿参数、1024 步自回归、512 个候选加 CLIP 打分，一次生成的算力开销论文完全没提，这直接决定了它能否落地。
5. **安全性讨论缺位**。论文没有讨论生成内容的滥用风险，对比一年后的 DALL·E 2 论文专门写了 Limitations and Risks 一节，这是一个明显的时代差异。

## 参考

- Ramesh et al., 2021, Zero-Shot Text-to-Image Generation, ICML 2021
- Radford et al., 2021, Learning Transferable Visual Models From Natural Language Supervision (CLIP)
- Razavi et al., 2019, Generating Diverse High-Fidelity Images with VQ-VAE-2
- Ramesh et al., 2022, Hierarchical Text-Conditional Image Generation with CLIP Latents（DALL·E 2 / unCLIP，见本站 [unclip-2022](/a/unclip-2022)）
