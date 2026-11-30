---
title: "GPT-1：用无监督预训练 + 有监督微调做通用语言理解"
slug: gpt-1-2018
parent: llm
link: https://cdn.openai.com/research-covers/language-unsupervised/language_understanding_paper.pdf
venue: OpenAI 技术报告 2018
date: 2026-11-30
authors: Alec Radford, Karthik Narasimhan, Tim Salimans, Ilya Sutskever（OpenAI）
tags: [NLP, 预训练语言模型, Transformer, 迁移学习]
summary: "GPT-1 用 12 层 Transformer decoder 在 BooksCorpus 上做左到右语言建模预训练，再用任务相关的输入变换 + 线性输出层微调，用一个任务无关模型在 12 个 NLU 任务中的 9 个刷新 SOTA，GLUE 从 68.9 提到 72.8。它确立了「生成式预训练 + 判别式微调」的两阶段范式，是 BERT 与整个大模型时代的直接前身。"
---

## 论文信息

- **论文地址**：<https://cdn.openai.com/research-covers/language-unsupervised/language_understanding_paper.pdf>（OpenAI 官方 PDF；这篇论文未上架 arXiv）
- **代码地址**：未开源（截至 2026-11-30，OpenAI 从未发布 GPT-1 的官方训练代码与权重）
- **项目主页**：未提供。OpenAI 官方博客 <https://openai.com/index/language-unsupervised/> 是发布时的介绍文章，属于博客而非项目主页
- **作者与机构**：Alec Radford、Karthik Narasimhan、Tim Salimans、Ilya Sutskever（全部来自 OpenAI）。OpenAI 是 2015 年成立的 AI 研究公司<span data-fact="prior">，成立时定位为非营利研究实验室，Ilya Sutskever 是其联合创始人兼研究总监，也是 Transformer 原论文（Attention Is All You Need）的作者之一</span>；Alec Radford 此前以 char-rNN、GAN 等工作知名<span data-fact="prior">。本文是 OpenAI 在 NLP 方向的第一篇代表作，直接铺垫了次年的 GPT-2</span>

> **审稿人速览**：用「Transformer decoder 左到右语言建模预训练 + 拼接式输入变换微调」这一个任务无关框架，在 12 个语言理解任务里拿下 9 个 SOTA，GLUE 平均分 68.9 → 72.8。最大的疑点：论文自己的消融显示去掉辅助语言建模损失后平均分反而从 74.7 升到 75.0，λ=0.5 的收益主要只体现在大数据集上，与正文「辅助目标帮助学习」的表述有张力。

## 1. Research Problem

自然语言理解（NLU）由一堆形态各异的标注任务组成：文本蕴含、问答、语义相似度、文本分类。<span data-fact="paper">论文的核心动机是标注数据稀缺</span>：判别式模型每个任务都要从零用人工标注训练，在标注匮乏的领域表现受限。与此同时，无标注文本几乎是无限的，但<span data-fact="paper">要从无标注文本里学到超过词级的信息，存在两个悬而未决的问题：什么优化目标学到的表示最利于迁移、学到的表示用什么方式迁移到目标任务最有效</span>。

解决它的价值很直接：<span data-fact="paper">如果能先在海量无标注文本上训练一个「通用表示」，再以极小的改动适配到每个任务，就摆脱了对每个任务专属架构的依赖</span>。这个目标后来演变成整个预训练语言模型范式：GPT-2、GPT-3 到今天的对话大模型，训练流程的骨架都是这里定下的。

## 2. Prior Work

<span data-fact="prior">词向量（word2vec、GloVe）是当时最成功的无监督预训练产物，被广泛用于各种 NLP 任务，但它们只迁移词级信息，句子以上的语义要靠下游模型自己学</span>。

往句子级走的路线有三条：

1. **句子表示**：用无标注语料训练 sentence embedding（如 GenSen），作为特征喂给下游模型。<span data-fact="paper">这类方法在 GLUE 上明显不够强（GenSen GLUE 71.4 只出现在个别 NLI 数据集）</span>。
2. **LM 预训练 + 微调**：Dai et al. 的语言模型预训练和 ULMFiT（Howard & Ruder）已经做了「预训练再微调」，<span data-fact="paper">但它们都用 LSTM，预测能力被限制在短距离依赖上</span>，且只在文本分类上验证过。
3. **辅助特征**：把预训练 LM（如 ELMo）的隐层表示作为附加特征拼进任务专属模型。<span data-fact="paper">这要求每个任务引入大量新参数与专属架构，预训练部分与任务头之间没有共享迁移</span>。

ELMo 是最直接的对照：<span data-fact="paper">它用双向 LSTM 在 1B Word Benchmark 上做特征式预训练，该语料按句子级别打乱，长程结构被破坏</span>；GPT-1 则选了含连续长文本的 BooksCorpus，并用注意力机制直接建模长距离依赖。

## 3. Core Intuition

一句话：<span data-fact="paper">把「读万卷书」（在 7000 多本书上做语言建模）和「做真题」（在每个标注任务上微调）拆成两个阶段，中间共享同一个 Transformer</span>。

关键不是两阶段本身（ULMFiT 已做过），而是两个选择的叠加：第一，预训练用 Transformer decoder 而不是 LSTM，<span data-fact="paper">多头自注意力给文本提供了一个更有结构的记忆，处理长程依赖更稳，迁移也更鲁棒</span>；第二，迁移时不改架构，把所有结构化输入（句对、文档-问题-答案三元组）通过分隔符拼成一条 token 序列，让同一个模型原样处理十二种任务。这两点合起来意味着：预训练学到的每一个参数，包括注意力模式，都能原封不动地传给所有下游任务。

```chart
{ "type": "flow", "title": "两阶段训练框架", "nodes": [
  { "id": "a", "label": "无标注语料", "sub": "BooksCorpus 约 7000 本书", "col": 0 },
  { "id": "b", "label": "语言建模预训练", "sub": "12 层 decoder 左到右", "col": 1, "color": "kokikuchinashi" },
  { "id": "c", "label": "通用 Transformer", "sub": "768 维，117M 参数", "col": 2, "color": "kokikuchinashi" },
  { "id": "d", "label": "输入变换 + 微调", "sub": "拼接式输入，只加线性层", "col": 3 },
  { "id": "e", "label": "12 个 NLU 任务", "sub": "NLI / QA / 相似度 / 分类", "col": 4 }
], "edges": [["a","b"],["b","c"],["c","d"],["d","e"]],
"caption": "橙色为本文贡献核心：生成式预训练产出的通用 Transformer 直接以极小改动服务全部任务；流程按论文 Section 3 重绘" }
```

看橙色两个节点：预训练和通用模型本身就是方法贡献的全部，微调阶段只有一个线性层加分隔符 embedding 是新增参数。

## 4. Method

### 4.1 无监督预训练目标

给定 token 序列 $U = \{u_1, \dots, u_n\}$，最大化标准语言建模似然：

$$L_1(U) = \sum_i \log P(u_i \mid u_{i-k}, \dots, u_{i-1}; \Theta)$$

逐符号解释：$u_i$ 是第 $i$ 个 token；$k$ 是上下文窗口大小，条件里只有 $u_i$ 之前的 $k$ 个 token——左到右的单向设定；$\Theta$ 是神经网络（也就是那个 Transformer decoder）的全部参数；$\sum_i$ 对序列里每个位置求和，即整段文本的联合对数似然；$P(\cdot \mid \cdot)$ 由模型输出分布给出。直觉：模型读完前 $k$ 个词后猜下一个词，猜得越准，$L_1$ 越大。在这个目标下模型必须学会指代消解、句法、事实知识，因为它们都影响下一词的概率。

Transformer decoder 的前向计算：

$$h_0 = U W_e + W_p, \quad h_l = \mathrm{transformer\_block}(h_{l-1}), \quad P(u) = \mathrm{softmax}(h_n W_e^T)$$

逐符号解释：$U = (u_{-k}, \dots, u_{-1})$ 是上下文的 token 序列；$W_e$ 是 token embedding 矩阵；$W_p$ 是位置 embedding 矩阵（论文用可学习的，替换了原 Transformer 的正弦版本）；$h_0$ 是 token 与位置 embedding 之和；$h_l$ 是第 $l$ 层输出，$l$ 从 1 取到 $n$（层数，本文 $n=12$）；每个 transformer block 内部是带因果掩码的多头自注意力加逐位置前馈层；$h_n$ 是最后一层输出；输出分布用 $h_n W_e^T$ 与词表做内积再 softmax，即输出 embedding 与输入 embedding 绑定。注意 decoder 的自注意力带因果掩码，保证每个位置只能看到左边——这就是「GPT 里 G 的来源」。

### 4.2 有监督微调

预训练完成后，标注数据 $C$ 中每个样本是 token 序列 $x_1, \dots, x_m$ 和标签 $y$。把序列喂进同一个 Transformer，取最后一个 token 在最后一层的激活 $h_l^m$，接一个新增的线性层 $W_y$：

$$P(y \mid x_1, \dots, x_m) = \mathrm{softmax}(h_l^m W_y)$$

逐符号解释：$h_l^m$ 的上标 $m$ 表示取序列最后一个位置的激活，它通过因果注意力「看过」全部 $m$ 个输入；$W_y$ 是唯一的新增参数矩阵，维度 768×类别数；softmax 把分数变成类别分布。微调目标最大化：

$$L_2(C) = \sum_{(x,y)} \log P(y \mid x_1, \dots, x_m)$$

其中 $\sum_{(x,y)}$ 对所有标注样本求和。论文还发现加上语言建模作为辅助目标有助于泛化并加速收敛：

$$L_3(C) = L_2(C) + \lambda \cdot L_1(C)$$

$\lambda$ 是两项的权重，本文取 $\lambda = 0.5$。直觉：微调时顺便让模型继续做下一词预测，相当于给判别任务加了一个正则，防止小数据集把预训练权重带偏。整个微调新增的参数只有 $W_y$ 和分隔符 token 的 embedding。

### 4.3 任务特定的输入变换

由于预训练处理的是连续文本，结构化输入要通过分隔符拼成一条序列（traversal-style 变换，每个变换前后加随机初始化的起止符 $\langle s \rangle$、$\langle e \rangle$）：

- **文本蕴含**：前提 $p$ 与假设 $h$ 用分隔符 `$` 符号直接拼接成一条序列，最后一个位置的激活接分类层输出三分类。
- **语义相似度**：两句话没有天然顺序，于是两个顺序各拼一条序列，各自过一遍模型，得到两个 $h_l^m$ 按元素相加后再接输出层。
- **问答与常识推理**：给定文档 $z$、问题 $q$、候选答案 $\{a_k\}$，每个候选拼成 `[z; q; $; a_k]`，各自独立过模型，最后对每个候选的输出做 softmax 选出答案。

这意味着十二个任务共用同一架构，每个任务只多一个 $W_y$。

### 4.4 一个具体例子：RTE 文本蕴含

输入是前提「A man is playing a guitar」和假设「Someone is performing music」。微调阶段把两条文本用 `$` 分隔符拼成起止符包裹的一条序列，BPE 分词后逐 token 转成 embedding 加位置 embedding，过 12 层带因果掩码的自注意力，取最后位置的 768 维向量乘以 $W_y$，softmax 得到 entailment / contradiction / neutral 的概率，与真实标签算交叉熵，连同辅助语言建模损失一起反传，3 个 epoch、学习率 6.25e-5 即可收敛。

![GPT-1 论文 Figure 1：左为 Transformer 架构与两阶段训练目标，右为各类任务的输入变换（来自论文原文）](./images/pipeline.jpg)

看右半：分类、蕴含、相似度、问答四种任务的输入都被折成「Start → 文本 → Delimiter → 文本 → Extract → Linear」的同构管线，这就是「一个模型打十二个任务」在架构上的兑现。

### 4.5 模型与训练配置

<span data-fact="paper">12 层 decoder-only Transformer，768 维隐状态，12 个注意力头，前馈层内部维度 3072；Adam 优化器，峰值学习率 2.5e-4，前 2000 步线性 warmup 后余弦退火到 0；batch 为 64 条 512 token 的连续序列，训练 100 epoch；BPE 词表 4 万次合并；GELU 激活；dropout 0.1；权重初始化 N(0, 0.02)；非 bias/gain 权重加 w=0.01 的修正 L2 正则</span>。预训练语料为 BooksCorpus，<span data-fact="paper">token 级困惑度做到 18.4</span>。<span data-fact="paper">论文未给出参数总数</span>，<span data-fact="prior">按 12 层×768 维的结构计算约为 117M 参数，这是社区通行的口径</span>。预训练在 AWS 上用 8 块 GPU 训了约一个月<span data-fact="prior">（此细节出自 OpenAI 博客与后续 GPT-2 论文的回顾，原论文正文未写）</span>。

## 5. 相比其他工作的增量

方法层面：第一，把「LM 预训练 + 微调」的载体从 LSTM 换成 Transformer decoder，长程依赖建模能力是选择它而不是 ELMo 式双向 LSTM 的核心理由；第二，任务无关的拼接式输入变换，让迁移不再需要任务专属架构——之前的方法（如 ELMo 特征拼接）每个任务都要设计新模型；第三，微调时的辅助语言建模损失 $L_3 = L_2 + \lambda L_1$。

实验层面：<span data-fact="paper">单个任务无关模型在 12 个数据集里刷新 9 个 SOTA：MNLI-m +1.5、SciTail +5.0、QNLI +5.8、SNLI +0.6、Story Cloze +8.9、RACE +5.7、QQP F1 +4.2、STS-B +1.0、CoLA +10.4（35.0 → 45.4 Mathews 相关），GLUE 总分 68.9 → 72.8</span>。审稿人核对：这些基线大多是单模型或集成模型的异构架构最优，GPT-1 单模型在很多任务上直接超过了别人的集成（如 CAFE 5x ensemble 的 MNLI 80.2 vs 本文 82.1），差距的量级与「预训练数据长程结构 + 架构升级」两个因素都吻合，不算离谱；但 RTE 只有 56.0，低于多任务 BiLSTM 的 61.7，论文自己也承认了。

```chart
{ "type": "bars", "title": "GPT-1 vs 之前最佳（准确率 / 相关度）", "caption": "数据来自论文 Table 2 与 Table 4；绿色为之前最佳（多为集成模型），橙色为 GPT-1 单模型。RTE 是 12 个任务里没刷动的一个", "y": { "label": "分数" }, "series": [
  { "name": "之前最佳", "points": [["MNLI-m", 80.6], ["SciTail", 83.3], ["QNLI", 82.3], ["Story Cloze", 77.6], ["RACE", 53.3], ["CoLA", 35.0], ["QQP", 66.1], ["RTE", 61.7]], "color": "tokiwa" },
  { "name": "GPT-1", "points": [["MNLI-m", 82.1], ["SciTail", 88.3], ["QNLI", 88.1], ["Story Cloze", 86.5], ["RACE", 59.0], ["CoLA", 45.4], ["QQP", 70.3], ["RTE", 56.0]], "color": "kokikuchinashi" }
] }
```

柱子上最容易看到的两根：Story Cloze 高出 8.9 个点（多句故事的常识推理），CoLA 高出 10.4（语法可接受度判断）；唯一绿色更高的 RTE，正是最小的数据集（2490 条），指向小样本下预训练模型的劣势，第 6 节的消融会呼应这一点。

## 6. 多个改进中哪个最有效

论文自己的消融（Table 5，9 个任务平均分）给出了清晰排序：

```chart
{ "type": "bars", "title": "消融：平均分对比（Table 5）", "caption": "数据来自论文 Table 5，9 个任务无权平均。去掉预训练掉 14.8 分，换 LSTM 掉 5.6 分；去掉辅助 LM 目标平均分反而略升 0.3", "y": { "label": "9 任务平均分", "domain": [55, 78] }, "series": [
  { "name": "完整模型", "points": [["完整 Transformer", 74.7]], "color": "kokikuchinashi", "labels": true },
  { "name": "去掉预训练", "points": [["无预训练 Transformer", 59.9]], "color": "tokiwa", "labels": true },
  { "name": "去掉辅助 LM", "points": [["无辅助 LM", 75.0]], "color": "wakatake", "labels": true },
  { "name": "换 LSTM", "points": [["LSTM + 辅助 LM", 69.1]], "color": "usugaki", "labels": true }
] }
```

三个结论，重要性递减但反直觉程度递增：

1. **预训练本身贡献最大**：去掉预训练平均分从 74.7 掉到 59.9（-14.8），且所有任务无一例外受损。这是最没有争议的一条。
2. **Transformer 对 LSTM 贡献次之**：同样框架换成单层 2048 单元 LSTM 掉 5.6 分，九个任务里 LSTM 只在 MRPC 上赢。
3. **辅助 LM 损失的贡献最弱，甚至为负**：<span data-fact="paper">去掉辅助目标后平均分 75.0 反而高于完整模型的 74.7；逐任务看，辅助目标只在 MNLI、QNLI、QQP 这些大数据集上有帮助（如 RTE 56.0 → 54.4），小数据集上是伤害</span>。论文正文说辅助目标「帮助学习」，表里的平均分却不支持这个总体表述——<span data-fact="infer">更准确的读法是：辅助目标是给大数据集的正则，λ=0.5 并非普适最优，这与审稿人速览指出的疑点一致</span>。另外 Figure 2 左图显示迁移层数越多越好（MultiNLI 上全迁移比只迁移 embedding 高约 9 个点），Figure 2 右图显示 zero-shot 启发式性能随预训练进程稳步上升，说明<span data-fact="paper">生成式预训练确实在语言建模过程中顺带学会了多种任务相关功能</span>。

## 7. 不足与开放问题

论文自述的局限：<span data-fact="paper">RTE 上 56.0 低于多任务 BiLSTM 的 61.7，作者推测多任务训练能补上但未验证</span>；辅助 LM 目标只在大数据集有效；整体是判别式微调，每个任务仍要单独微调一次，没有统一的推理接口。

审稿人视角的额外质疑：

1. **单向注意力的天花板**。左到右语言建模在蕴含、相似度这类需要两段文本交互的任务上天然吃亏，每一层里后半句永远看不到前半句之外的右文。半年后 BERT 用双向掩码语言模型 + 更大规模直接在 11 个 NLU 任务上压过 GPT-1，MNLI 上 86.6 vs 82.1<span data-fact="prior">，是这条路线之争的直接裁决</span>。
2. **数据隔离不干净**。<span data-fact="paper">论文用 BooksCorpus 预训练，而 MultiNLI 的文类包含流行小说</span>，预训练语料与评测数据存在潜在重叠风险，当时没有做去重审查，这是后续预训练工作普遍被追问的问题。
3. **长文本 vs 标注语料的混淆**。Table 5 里预训练收益 -14.8 与架构收益 -5.6 没有交叉消融（LSTM 在同量 BooksCorpus 上预训练会怎样），无法完全分离「语料更长程」和「注意力机制」两个因素的贡献。<span data-fact="infer">结合 ELMo（LSTM 也能从预训练大幅受益）判断，两者都有贡献但机制不同</span>。
4. **零样本分析的启发式性质**。四种 zero-shot 解法都是为每个任务手工设计的打分技巧，离「预训练模型即接口」还有距离，这个缺口要到 GPT-2/GPT-3 才真正补上。

站在 2026 年回看，这篇文章最持久的贡献是那个两阶段范式本身：<span data-fact="infer">后来 BERT 修改的是预训练目标和规模，GPT-2/GPT-3 放弃的是微调阶段，但「先在海量无标注文本上学通用表示」这一步从未被推翻</span>。

## 参考

- Radford, Narasimhan, Salimans, Sutskever. Improving Language Understanding by Generative Pre-Training. OpenAI, 2018.
- Peters et al. Deep contextualized word representations (ELMo). NAACL 2018.
- Howard & Ruder. Universal Language Model Fine-tuning (ULMFiT). ACL 2018.
- Vaswani et al. Attention Is All You Need. NeurIPS 2017.
- Devlin et al. BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding. 2018.
