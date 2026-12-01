---
title: "CLIP：用 4 亿对网络图文，把图像分类变成「哪句话配这张图」"
slug: clip-2021
parent: image-text-matching
link: https://arxiv.org/abs/2103.00020
venue: ICML 2021
date: 2026-12-01
authors: Alec Radford, Jong Wook Kim, Chris Hallacy, Aditya Ramesh, Gabriel Goh, Sandhini Agarwal, Girish Sastry, Amanda Askell, Pamela Mishkin, Jack Clark, Gretchen Krueger, Ilya Sutskever（OpenAI）
tags: [视觉语言预训练, 对比学习, 零样本分类, ViT, 鲁棒性]
summary: "CLIP 用对比目标在 4 亿网络图文对上同时训练图像编码器和文本编码器，推理时把类别名写成句子、用文本编码器生成分类器。零样本 ImageNet 76.2%，追平用 128 万标注训练的 ResNet-50；在 7 个自然分布偏移数据集上鲁棒性差距最多缩小 75%。最大疑点是成本与短板：论文估计要再涨约 1000 倍算力才能到全面 SOTA，MNIST 手写数字只有 88%，数数、卫星图、肿瘤检测接近随机。"
---

## 论文信息

- **论文地址**：<https://arxiv.org/abs/2103.00020>（ICML 2021，PMLR 139:8748–8763）
- **代码地址**：[GitHub · openai/CLIP](https://github.com/openai/CLIP)，含 PyTorch 实现和 ViT-B/32、ViT-B/16、ViT-L/14 及 ResNet 系列的预训练权重，并附模型卡（Model Card）
- **项目主页**：未单独提供；官方入口是 OpenAI 博客 [CLIP: Connecting Text and Images](https://openai.com/index/clip/)（2021-01-05，与 DALL·E 同日发布）
- **作者与机构**：Alec Radford、Jong Wook Kim（共同一作）、Chris Hallacy、Aditya Ramesh、Gabriel Goh、Sandhini Agarwal、Girish Sastry、Amanda Askell、Pamela Mishkin、Jack Clark、Gretchen Krueger、Ilya Sutskever，全部来自 OpenAI（美国旧金山）。<span data-fact="prior">OpenAI 是 2015 年成立的人工智能研究公司，GPT 系列出自我监督预训练加零样本迁移的思路，本文一作 Radford 是 GPT 系列的第一作者，本文可以看作"把 GPT 的玩法搬到视觉上"的一次尝试；共同一作 Kim 与 Ramesh、Goh 分别是后来 GLIDE 和 DALL·E 的作者。</span>

> **审稿人速览**：这篇论文的目标是把 NLP 里"自监督预训练 + 零样本迁移"的范式搬到计算机视觉，办法是改成用自然语言做监督信号。做法极简：图像编码器和文本编码器各自把输入 embed 到同一空间，batch 内 N 个真实配对的余弦相似度最大化、N²−N 个错误配对最小化。最关键的数字：4 亿图文对、batch 32768、零样本 ImageNet 76.2%（追平 ResNet-50）、27 个数据集里 16 个胜过 ResNet-50 特征上的全监督线性分类器。最大的疑点：论文自己估计零样本 CLIP 要再涨约 1000 倍算力才能全面达到 SOTA，并且在数数、卫星图、手写数字等任务上接近随机，这说明它学到的主要是"网上常见的图文对应"，不是通用的视觉推理。

## 1. Research Problem

论文要解决的问题是：怎样让视觉模型不依赖人工标注的固定类别集合，直接从自然语言监督里学到可迁移的表示。

这个问题为什么重要，论文给了三层背景。

第一层是标注贵。<span data-fact="paper">SOTA 视觉系统用非常大的算力训练，Mahajan et al. (2018) 训练 ResNeXt101-32x48d 用了 19 GPU 年，Xie et al. (2020) 训练 Noisy Student EfficientNet-L2 用了 33 TPUv3 核年，而这两种系统都只预测 1000 个 ImageNet 类别。</span>想学到开放的视觉概念集合，靠人工标 1000 类这种模式扩展不动。

第二层是标注窄。<span data-fact="paper">标准的 ImageNet 模型只在 1000 个类别上监督，新任务需要新数据；而 COCO、STS-B 这些"只在固定任务上训练"的基准，直接促进了 task-specific 架构的流行，BERT 式的任务无关预训练才让 NLP 摆脱了这种局面。</span>

第三层是灵活性和鲁棒性。<span data-fact="paper">用自然语言做监督可以让模型在推理时"临时"生成分类器，不必重新训练；同时论文假设，从覆盖面更广的网上数据学习，得到的模型更能应对自然分布偏移。</span>

论文的核心论点是：预测哪段文字配哪张图，是一个高效且可扩展的预训练任务。

## 2. Prior Work

此前的路线按"用什么监督"分三类。

**用标签做监督的自监督 / 监督预训练**。<span data-fact="paper">MoCo、SimCLR、BYOL、SimCLRv2 等对比或自监督方法在 ImageNet 上学表示，再用线性探针评测；Instagram 预训练的 ResNeXt、BiT、Noisy Student EfficientNet 则是大规模有监督预训练。</span>局限是表示只围绕 ImageNet 的 1000 类组织，下游任务要迁移就必须重新拟合一个分类头。

**用文字做监督的小规模尝试**。。<span data-fact="paper">从 2015 年前后起，有一批工作用自然语言监督学视觉表示，VirTex 从头联合训练图像 CNN 和文本 Transformer 预测 caption，ICMLM 用掩码语言建模，ConVIRT 在医疗影像上用对比目标。</span>局限是效率与规模：Li et al. (2017) 的 Visual N-Grams 在 ImageNet 上零样本只有 11.5%，比替代方法低得多，自然语言监督因此一直是小众方向。

**零样本学习**。<span data-fact="paper">计算机视觉里的零样本学习通常指 Lampert et al. (2009) 以来"对未见过的类别做分类"的研究，多依赖类别的属性标注或 WordNet 等结构。</span>局限是要预先准备与任务绑定的辅助信息。

论文相对它们的增量：把 ConVIRT 的对比目标简化后从头训练，并推到 4 亿图文对；同时系统地把"零样本迁移"当作与 ImageNet 预训练并列的评测维度，覆盖 30 多个数据集。

## 3. Core Intuition

核心直觉一句话：一张图和一句话如果本来是一对，它们在某个空间里就应该离得近；把这个"配对"任务做到足够大的规模，编码器为了配对成功，就必须真的认得图里的东西。

为什么选对比目标而不是预测 caption？<span data-fact="paper">预测 caption 的精确词语很难，因为同一张图可以配的文字描述千差万别，模型容量被花在"猜词"上；对比目标只要求从 batch 里挑出正确配对，任务简单得多。</span>论文的实验（Figure 2）是：一个 6300 万参数的 Transformer 语言模型学 ImageNet 类别的速度比预测词袋的基线慢 3 倍，换成 CLIP 的对比目标后又比词袋快 4 倍。

```chart
{ "type": "flow", "title": "对比预训练与零样本分类", "nodes": [
  { "id": "pairs", "label": "N 对图文", "sub": "batch 32768", "col": 0 },
  { "id": "enc", "label": "图像编码器 + 文本编码器", "sub": "各自 embed 后做 L2 归一化", "color": "kokikuchinashi", "col": 1 },
  { "id": "sim", "label": "N×N 相似度矩阵", "sub": "对角线为正确配对", "color": "kokikuchinashi", "col": 2 },
  { "id": "loss", "label": "对称交叉熵", "sub": "按行、按列各算一次", "col": 3 },
  { "id": "zs", "label": "零样本分类器", "sub": "类别名填进提示句，文本编码器编码", "col": 4 }
], "edges": [["pairs","enc"],["enc","sim"],["sim","loss"],["sim","zs"]], "caption": "按论文 Figure 1 与第 2.2、3.1.1 节整理。橙色标出本文的核心：对齐的嵌入空间，以及由它得到的相似度矩阵；右侧一格是训练完成后如何复用。" }
```

看中间一格：一个 batch 有 N² 个相似度，只有 N 个是正例。这个矩阵既是训练目标，也是推理时的分类器——把 N 行文本换成"类别名填进提示句"的 N 句话，矩阵的每一列就是一个类别。

## 4. Method

### 4.1 整体结构与目标函数

给定 batch 内 $N$ 个（图像，文本）对，图像编码器 $f(\cdot)$ 和文本编码器 $g(\cdot)$ 分别输出 $d$ 维向量，经可学习的温度 $\tau$ 缩放后计算余弦相似度矩阵。损失是

$$L=\frac{1}{2}\Big[\mathrm{CE}\big(\mathrm{rows}(S),\,y\big)+\mathrm{CE}\big(\mathrm{cols}(S),\,y\big)\Big],\qquad S_{ij}=\frac{f(x_i)\cdot g(t_j)}{\tau}$$

逐符号看：$x_i$、$t_j$ 是第 $i$ 张图和第 $j$ 段文本；$f(x_i)\cdot g(t_j)$ 是归一化嵌入的点积，即余弦相似度；$\tau$ 是可学习温度，<span data-fact="paper">初值设为 0.07，并裁剪防止把 logits 放大超过 100 倍，论文说这是训练稳定所必需的；</span>$S$ 是 $N\times N$ 矩阵；$y$ 是对角线索引 $(1,2,\dots,N)$；$\mathrm{CE}$ 是交叉熵；$\mathrm{rows}$、$\mathrm{cols}$ 分别表示按行和按列取 softmax；$\frac{1}{2}$ 让两部分等权。直觉：按行看是"给图找句子"，按列看是"给句子找图"，两个方向都要会。

![Figure 1：上排是 CLIP 的预训练：对每张图和每段文本做编码，计算余弦相似度，用对称交叉熵最大化正确配对的相似度；下排是零样本预测：把目标数据集的类别名填进提示句，用文本编码器得到一组文本嵌入，与图像嵌入比较，取相似度最高者（来自论文原文）](./images/summary.png)

看左上的矩阵：对角线上的格子是正例。训练做的事就是让对角线变亮、其他地方变暗。

### 4.2 数据

<span data-fact="paper">论文构建了 4 亿（图像，文本）对的数据集 WIT（WebImageText）。为了尽量覆盖视觉概念，构建时搜索文本包含 50 万个查询词之一的图文对，基础查询表是英文维基百科里出现至少 100 次的所有单词，再加上点互信息高的二元组、搜索量超过一定值的维基条目名，最后补上所有 WordNet 同义词集；每个查询最多取 2 万对以做近似类别平衡。数据集总词数与训练 GPT-2 的 WebText 相当。</span>

### 4.3 模型与训练

- **图像编码器**：ResNet 系列包括 RN50、RN101 和按 EfficientNet 风格放大的 RN50x4、RN50x16、RN50x64（约 4、16、64 倍 ResNet-50 算力）；ViT 系列包括 ViT-B/32、ViT-B/16、ViT-L/14，<span data-fact="paper">在 ViT 原实现上只加了一处改动：patch 嵌入与位置嵌入相加后再加一层 LayerNorm，初始化方案略有不同。</span>
- **文本编码器**：<span data-fact="paper">63M 参数、12 层、宽 512、8 个注意力头的 Transformer，小写 BPE，词表 49,152，最大序列长度 76；首尾加 [SOS] 和 [EOS]，取最高层在 [EOS] 位置的激活，LayerNorm 后线性投影到多模态嵌入空间。</span>
- **优化**：<span data-fact="paper">所有模型训练 32 个 epoch，Adam 加解耦权重衰减，余弦学习率调度，batch 32768，混合精度；为省内存用梯度检查点、半精度 Adam 统计和半精度随机舍入的文本编码器权重。超参先在 ResNet-50 上用网格搜索、随机搜索和手调确定，再按经验迁移到更大模型。</span>
- **算力**：<span data-fact="paper">最大的 ResNet（RN50x64）在 592 块 V100 上训了 18 天，最大的 ViT（ViT-L/14）在 256 块 V100 上训了 12 天；论文还把 ViT-L/14 在 336 像素分辨率上多训一个 epoch，记作 ViT-L/14@336px，除非特别说明，论文里的"CLIP"都指这个模型。</span>

### 4.4 零样本分类与提示工程

<span data-fact="paper">给定一个数据集，把每个类别名放进"A photo of a {label}."这样的句子里，用文本编码器编码后得到零样本分类器权重；图像编码器的输出与之做比较即得预测。分类器只需算一次并缓存，成本可以摊到整个数据集上。</span>

论文给了一个漂亮的解读：<span data-fact="paper">按这个视角，CLIP 预训练的每一步都在优化一个"每类只有 1 个样本、共 32768 个类、类别用自然语言定义"的代理数据集上的随机分类器性能。</span>

提示工程有三类技巧：<span data-fact="paper">（1）加任务相关的上下文，比如细粒度分类时写"A photo of a {label}, a type of pet."，仅"A photo of a"这一句就让 ImageNet 准确率提高 1.3%；（2）用同义提示做集成，比如"A photo of a"、"A picture of a"、"An image of a"等模板；（3）对类名做多视角描述做集成。</span>效果是 <span data-fact="paper">在 36 个数据集上平均提高近 5 个点，相当于基线零样本方法多花 4 倍算力。</span>

### 4.5 一个具体例子走完 Input → Output

任务是把 Oxford IIT Pets 的 37 种猫狗品种分类。第一步，把 37 个品种名各填进"A photo of a {label}, a type of pet."，经文本编码器得到 37 个向量并缓存。第二步，对一张测试图片，图像编码器（ViT-L/14@336px，输入 336×336）输出一个向量，与 37 个文本向量算余弦相似度。第三步，取最大的一项作为预测。全程没有任何一张 Pets 的标注图片参与训练，<span data-fact="paper">CLIP 在这个任务上的零样本准确率是 93.5%（每类平均准确率）。</span>

## 5. 相比其他工作的增量

**方法层面**：（1）证明对比目标比预测 caption 高效一个数量级，并把自然语言监督推到 4 亿对、8 个模型的规模；（2）零样本分类器的"提示工程 + 集成"流程；（3）用零样本伪标签在 ImageNet 上做零样本提升。

**实验层面**：30 多个数据集的零样本迁移、27 个数据集上的线性探针、7 个自然分布偏移数据集的鲁棒性、与人做 few-shot 对比、数据重叠分析、偏见与监控（surveillance）讨论。

审稿人核对三条强 claim：

- "零样本追平 ResNet-50"。<span data-fact="paper">Table 1：最好的 CLIP 模型在 ImageNet 上零样本 76.2%，top-5 为 95%；Visual N-Grams 四年前是 11.5%。</span>成立，但对照的 ResNet-50 是 2015 年的模型。
- "零样本胜过全监督线性探针"。<span data-fact="paper">Figure 5：在 27 个数据集的评测集上，零样本 CLIP 在 16 个上胜过 ResNet-50 特征上拟合的全监督逻辑回归。</span>"略多于一半"是准确描述，但论文也承认这个基线在多数数据集上已远低于 SOTA。
- "对分布偏移更鲁棒"。<span data-fact="paper">Figure 13：零样本 CLIP 把 ImageNet 模型的"鲁棒性差距"最多缩小 75%。</span>成立，是本文最有说服力的结果。

```chart
{ "type": "bars", "title": "ImageNet 零样本准确率：四年前后的零样本方法", "x": { "label": "方法" }, "y": { "label": "top-1 准确率 (%)", "domain": [0, 100] }, "series": [
  { "name": "零样本（不用 ImageNet 训练集）", "points": [["Visual N-Grams (2017)", 11.5], ["CLIP ViT-L/14@336px (2021)", 76.2]], "color": "kokikuchinashi" },
  { "name": "全监督参照", "points": [["ResNet-50（用 128 万标注）", 76.3]], "color": "midori" }
], "marks": [ { "type": "hline", "y": 76.3, "label": "ResNet-50" } ], "caption": "数据来自论文 Table 1 及第 3.1.3 节；论文称零样本 CLIP 追平原版 ResNet-50，这里的 76.3 取 He et al. (2016) 报告的单模型 top-1 值。" }
```

看右边两根柱子：零样本方法和用 128 万标注训出来的模型站在同一条线上，这是本文的标志性结果。

## 6. 多个改进中哪个最有效

论文没有拆解架构组件，但它给出了两类很干净的分析。

**目标函数的选择是最大的单项改进**。<span data-fact="paper">Figure 2 在固定算力下比较三种预训练目标，Transformer 预测 caption 比词袋基线慢 3 倍，对比目标比词袋快 4 倍，合计一个数量级以上。</span>论文明确说，训练效率是把自然语言监督做成的关键，最终方法就是按这个指标选的。

**规模与提示工程各贡献多少**。<span data-fact="paper">论文训练了 8 个跨近两个数量级算力的模型，零样本性能是算力的平滑函数；Figure 4 显示提示工程加集成在 36 个数据集上平均提升近 5 个点，"相当于基线多花 4 倍算力"，而且在预测很多样本时是免费的。</span>

```chart
{ "type": "bars", "title": "人 vs CLIP：Oxford IIT Pets 零样本与 few-shot 准确率", "x": { "label": "评测对象" }, "y": { "label": "每类平均准确率 (%)", "domain": [0, 100] }, "series": [
  { "name": "人类（5 人投票，全数据集）", "points": [["零样本", 53.7], ["每类给 1 张", 75.7], ["每类给 2 张", 75.7]], "color": "usugaki" },
  { "name": "CLIP 零样本", "points": [["零样本", 93.5]], "color": "kokikuchinashi" }
], "caption": "数据来自论文 Table 2。论文提醒，人类 few-shot 可以参照样例图，模型的 few-shot 不能，两者并非完全对应。" }
```

看左边两组柱子：没有任何样例时，人类认猫狗品种只有 53.7%，CLIP 是 93.5%。<span data-fact="paper">论文对此的解释很坦诚：这是" pre-trained zero-shot"对"in-context few-shot"，比较的是两种不同的学习方式；Figure 16 还显示 CLIP 觉得难的类别，人也觉得难。</span>

**什么没有用**：<span data-fact="paper">Figure 8 显示零样本性能比同一模型的线性探针平均低 10 到 25 个点，只有 5 个数据集能接近；Figure 14 显示用零样本伪标签在 ImageNet 分布上适配后，ImageNet 准确率提高 9.2% 到 85.4%，但偏移数据集上的平均准确率略降。</span>也就是说，零样本和"专精"之间有明显的取舍。

![Figure 13 左：零样本 CLIP 对分布偏移远比 ImageNet 模型鲁棒。虚线是"理想鲁棒模型"，ImageNet 准确率与其他自然图像分布上的准确率相同；灰点是被评测的 ImageNet 模型，偏离虚线越远鲁棒性差距越大（来自论文原文）](./images/robustness.jpg)

看灰点聚成的带：它们落在虚线下方，说明 ImageNet 分数虚高；CLIP 的点离虚线近得多。

## 7. 不足与开放问题

论文自述的局限：

- **离 SOTA 还远，且算力不够**。<span data-fact="paper">论文估计零样本 CLIP 要达到整体 SOTA 还需要约 1000 倍的算力增长，现有硬件不可行，必须改进计算和数据效率。</span>
- **很多任务接近随机**。<span data-fact="paper">细粒度分类（车型、花种、飞机型号）、数数、卫星图分类（EuroSAT、RESISC45）、淋巴结肿瘤检测（PatchCamelyon）、德国交通标志、KITTI 距离估计上表现很差；对预训练集里不太可能出现的全新任务，性能可能接近随机。</span>
- **真正的分布外数据仍然脆**。<span data-fact="paper">Rendered SST2 上表现好，但 MNIST 手写数字只有 88%，在原始像素上做逻辑回归都比它强；检索确认预训练集里几乎没有类似 MNIST 的图。</span>
- **不是为检测和分割设计的**。<span data-fact="paper">CLIP 不做目标检测和语义分割，对这类常见监控任务用处有限。</span>

审稿人视角的额外质疑：

1. **"零样本"包含人的先验知识**。提示工程和类别名本身是人类写进去的先验，"每类 0 个样本"的说法严格讲不成立；论文用 4 倍算力等价来量化这件事，但每个数据集的提示仍是手调的。
2. **对照基线偏弱**。Figure 5 的基线是 ResNet-50 特征加线性分类器，论文自己承认它在多数数据集上早已不是 SOTA；与 BiT、EfficientNet 的比较只在 Figure 6、10 中以 few-shot 或线性探针形式出现。
3. **数据重叠只是"记录"而非"剔除"**。<span data-fact="paper">论文用重复检测器把每个评测集切成 Overlap 与 Clean 两部分，Figure 17 显示 35 个数据集中只有 5 个的重叠部分准确率有统计显著的差别，其中 2 个在重叠部分反而更差；多数数据集重叠比例只有个位数百分比。</span>方法是透明的，但检测器阈值是人工设定的。
4. **偏见分析只覆盖了少数维度**。<span data-fact="paper">在 FairFace 上，4.9% 的人像被分到"动物"类，其中黑人图片约 14%，其他种族都低于 8%；16.5% 的男性图片被分到" thief / suspicious person / criminal"类，女性是 9.8%。</span>这些探针只针对美国语境下的几类刻板印象，其他文化语境下的偏见没有涉及。
5. **算力与数据不公开**。WIT 数据集没有发布，4 亿对的构成只给了一个 500,000 查询词的描述，复现只能依赖放出的权重。

## 参考

- Radford et al., 2021, Learning Transferable Visual Models From Natural Language Supervision, ICML 2021
- Zhang et al., 2020, Contrastive Learning of Medical Visual Representations from Paired Images and Text (ConVIRT)
- Li et al., 2017, Learning Visual N-Grams from Web Data
- Taori et al., 2020, Measuring Robustness to Natural Distribution Shifts in Image Classification
- Ramesh et al., 2021, Zero-Shot Text-to-Image Generation（DALL·E，见本站 [dalle-2021](/a/dalle-2021)）
- Nichol et al., 2021, GLIDE（见本站 [glide-2021](/a/glide-2021)）
