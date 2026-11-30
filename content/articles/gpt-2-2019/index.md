---
title: "GPT-2：语言模型是无监督多任务学习者"
slug: gpt-2-2019
parent: llm
link: https://cdn.openai.com/better-language-models/language_models_are_unsupervised_multitask_learners.pdf
venue: OpenAI 技术报告 2019
date: 2026-11-30
authors: Alec Radford, Jeffrey Wu, Rewon Child, David Luan, Dario Amodei, Ilya Sutskever（OpenAI）
tags: [语言模型, zero-shot, 多任务学习, Transformer, 扩展律]
summary: "GPT-2 提出核心论点：对足够高容量语言模型的下一词预测，本身就是无监督多任务学习。1.5B 参数模型在 WebText 上训练后，zero-shot 在 8 个语言建模基准中的 7 个刷新 SOTA，CoQA 阅读理解达 55 F1。最大疑点是 WebText 与测试集存在数据重叠，部分收益可能来自记忆。"
---

## 论文信息

- **论文地址**：<https://cdn.openai.com/better-language-models/language_models_are_unsupervised_multitask_learners.pdf>（<span data-fact="paper">未提交 arXiv，PDF 仅挂在 OpenAI 官网</span>）
- **代码地址**：[GitHub · openai/gpt-2](https://github.com/openai/gpt-2)（模型代码与 1.5B 权重<span data-fact="prior">在分阶段发布策略下陆续放出</span>）
- **项目主页**：未单独提供；OpenAI 发布时的官方博客是 [Better Language Models](https://openai.com/index/better-language-models/)（博客，不是项目主页）
- **作者与机构**：Alec Radford、Jeffrey Wu（共同一作）、Rewon Child、David Luan、Dario Amodei、Ilya Sutskever，全部来自 OpenAI（美国旧金山）。<span data-fact="prior">OpenAI 是 2015 年成立的人工智能研究公司，GPT 系列预训练语言模型（GPT-1、GPT-2、GPT-3）均出自其手，Dario Amodei 在 2021 年联合创立了 Anthropic，David Luan 后来联合创立了 Adept，Ilya Sutskever 则在 2024 年联合创立了 Safe Superintelligence。</span>

> **审稿人速览**：这篇论文的赌注是"任何有监督 NLP 任务都可以写成自然语言序列上的下一词预测，因此高容量语言模型在大而杂的语料上训练后，无需微调就能做任务"。最关键的数字：1.5B 参数的 GPT-2 zero-shot 在 8 个语言建模数据集中的 7 个刷新 SOTA，CoQA 上拿到 55 F1。最大的疑点：WebText 与若干测试集存在 8-gram 重叠（PTB 0.88%、1BW 3.75%），论文自认"提供小但一致的收益"，zero-shot 结果有多少是记忆成分很难精确剥离。

## 1. Research Problem

论文要回答的问题是：语言模型能不能不经过任何任务特定的训练，直接学会执行 NLP 任务。<span data-fact="paper">2018 年的主流范式是"预训练 + 有监督微调"：ELMo、GPT-1、BERT 都证明了预训练表示可以迁移，但每个新任务仍需要收集标注数据、训练一个任务头。</span>这条路有两个根本瓶颈：一是每个任务都要人工标注，<span data-fact="paper">当时最激进的多任务系统（decaNLP、MT-DNN 一系）也只组合了 10 到 17 个（数据集，目标函数）对</span>；二是单任务专家系统对分布偏移非常脆弱，<span data-fact="paper">论文引用阅读理解系统被对抗样本轻易击穿（Jia & Liang, 2017）等证据，把现状概括为"狭窄的专家，而非胜任的通才"。</span>

论文的动机是把多任务学习换一条腿走路。<span data-fact="paper">从元学习视角看，每个（数据集，目标函数）对只是"任务分布"里的一个训练样本，靠人工设计任务对来暴力堆数量是不可扩展的；但互联网上有一种任务监督信号是天然存在、无需标注的——人类用语言演示任务（翻译、问答、总结）的原始文本。</span>如果能证明语言模型在足够大、足够杂的语料上训练后开始自发地学会这些任务，就等于找到了一条通向无监督多任务学习的规模化路径。价值在于：下游使用者不再需要为每个任务造数据集，这是后来 GPT-3 的 few-shot、以及今天 prompt 时代的直接源头。

## 2. Prior Work

迁移学习这条线一直在向"更少任务特定组件"演进：<span data-fact="prior">先是词向量（word2vec、GloVe）作为任务架构的输入，然后是 RNN 的上下文表示迁移（Dai & Le 2015、ELMo），再到 GPT-1（Radford et al., 2018）与 BERT（Devlin et al., 2018）证明只迁移 Transformer 自注意力块就够了。</span>但它们的共同局限在机制上很明确：预训练只提供表示，任务能力仍靠微调阶段的参数更新注入，任务头和标注数据缺一不可。

另一条线证明过语言模型能零标注做某些特定任务：<span data-fact="prior">Schwartz et al. (2017) 用语言模型做常识推理，Trinh & Le (2018) 用 LM + Common Crawl 做了 Winograd Schema 挑战，GPT-1 论文附录也展示过生成式情感分析（SST）。</span>局限是这些工作各做一个任务、各自构造语料，没有人系统性回答"一个 LM 能同时无监督地做多少种任务"。多任务/元学习方向（One Model To Learn Them All、MAML、decaNLP）则受制于任务对数量：用显式任务条件化（架构级或算法级）去拟合十几个任务，样本效率远不足以覆盖人类语言的全部任务形态。

## 3. Core Intuition

核心直觉一句话：<span data-fact="paper">一个通用系统应该对同一输入按不同任务给出不同输出，即建模 $p(\text{output} \mid \text{input}, \text{task})$；而对自然语言来说，任务本身也是用语言表达的，所以 $p(\text{output} \mid \text{input}, \text{task})$ 可以被统一进 $p(\text{output} \mid \text{context})$ 的下一词预测——任务是上下文的一部分。</span>WebText 这类互联网语料里天然包含"把一段法文意思用英文再说一遍""文章开头 + TL;DR""文档 + 问答对话"这样的任务演示（论文 Table 1 就抓了真实的民间翻译段落），模型为了把下一词预测的损失压到最低，被迫学会在这些演示里推断"现在在做什么任务"并把它做好。

```chart
{ "type": "flow", "title": "任务即上下文：零样本多任务的统一视角", "nodes": [
  { "id": "a", "label": "互联网语料", "sub": "翻译/问答/摘要的天然演示", "col": 0 },
  { "id": "b", "label": "下一词预测", "sub": "唯一目标函数", "col": 1 },
  { "id": "c", "label": "隐式任务推断", "sub": "从上下文识别任务", "col": 2 },
  { "id": "d", "label": "零样本执行", "sub": "换 prompt 即换任务", "col": 3 }
], "edges": [["a","b"],["b","c"],["c","d"]], "caption": "按论文第 1、2 节论点整理：没有任何显式任务模块，任务条件化完全发生在语言序列内部。" }
```

这张图的重点在第三格：任务识别不是工程上接的一个分类器，而是下一词预测为了降低损失"顺便"学会的能力。<span data-fact="paper">论文用它解释了一个意外结果：WebText 建库时刻意剔除了非英文网页（检测出仅 10MB 法文），但 GPT-2 在 WMT-14 法译英上仍拿到 11.5 BLEU。</span>翻译能力来自语料中的民间双语演示，这正是"任务藏在上下文里"的直接证据。

## 4. Method

### 4.1 整体 Pipeline

GPT-2 的架构几乎就是 GPT-1 的放大版，Pipeline 上没有新模块：

```chart
{ "type": "flow", "title": "GPT-2 训练与零样本评测流水线", "nodes": [
  { "id": "wt", "label": "WebText", "sub": "Reddit 外链去重后 40GB", "col": 0 },
  { "id": "bpe", "label": "字节级 BPE", "sub": "词表 50257", "col": 1 },
  { "id": "tr", "label": "48 层 Transformer", "sub": "d_model 1600，前置 LayerNorm", "color": "kokikuchinashi", "col": 2 },
  { "id": "lm", "label": "下一词分布", "sub": "标准语言建模损失", "col": 3 },
  { "id": "zs", "label": "零样本评测", "sub": "不加任何参数更新", "col": 4 }
], "edges": [["wt","bpe"],["bpe","tr"],["tr","lm"],["lm","zs"]], "caption": "按论文 Table 2 与第 2 节整理；橙色标出相对 GPT-1 的核心变化所在（规模 + 架构微调）。" }
```

### 4.2 任务条件化公式

论文最核心的形式化只有一行：

$$p(\text{output} \mid \text{input}, \text{task})$$

逐符号看：$p(\cdot \mid \cdot)$ 是条件概率分布；$\text{output}$ 是任务要产生的文本，比如翻译的目标句、问题的答案、文章的摘要；$\text{input}$ 是任务的输入文本，比如源语言句子或待阅读的文档；$\text{task}$ 是要执行的任务标识。一个通用系统必须带第三项，否则同一个输入（"银行"）在不同任务（翻译 vs 词性标注 vs 消歧）下输出完全不同。论文的论点是：对语言模型来说不需要单独的机制来表达第三项，因为 <span data-fact="paper">$p(\text{output} \mid \text{input}, \text{task}) = p(\text{output} \mid \text{input}, \text{「自然语言写出的任务演示」})$，后者就是条件语言模型 $p(\text{output} \mid \text{context})$</span>。举例：给 CoQA 评测时，模型条件于「文档 + 对话历史 + 提问 + `A:`」，预测 `A:` 之后的词就是在做阅读理解——没有任何参数被更新。直觉类比：同一个 "Le chat noir"，上下文里是 "english sentence = french sentence = ..." 就输出翻译，上下文里是 "TL;DR:" 就输出摘要。

### 4.3 相对 GPT-1 的三处改动

$$\mathcal{L}(\mathcal{U}) = -\sum_{n=1}^{N} \ln \, p(u_n \mid u_1, \dots, u_{n-1}; \Theta)$$

这是标准的语言建模损失：$\mathcal{U}$ 是语料，$\mathcal{L}(\mathcal{U})$ 是损失；求和遍历序列的全部 $N$ 个词；$u_n$ 是第 $n$ 个 token，条件 $u_1,\dots,u_{n-1}$ 是它之前所有 token（decoder-only 的因果注意力保证这一点）；$\Theta$ 是模型参数；$\ln$ 是自然对数，负号把最大化对数似然转成最小化损失。改动都发生在这个目标的载体上：

- **LayerNorm 前置 + 末尾补一层**：<span data-fact="paper">LayerNorm 从残差块输出移到输入（类似 pre-activation ResNet，He et al., 2016），并在最后一个自注意力块之后再加一个 LayerNorm。</span>这解决了深 decoder 在训练初期激活值漂移的问题，是 48 层能稳定训起来的前提。直觉上，pre-LN 让残差主干上流过的是"未归一化增量"，梯度可以不经过 LayerNorm 直通底层。
- **残差层权重初始化缩放 $1/\sqrt{N}$**：初始化时把每个残差分支的输出权重按 $1/\sqrt{N}$ 缩小（$N$ 是残差层数），逐符号看：$\sqrt{\cdot}$ 是平方根，$N$ 随深度增大，于是每个分支的初始方差变小，使得残差路径上的激活方差在加到 48 层深时不随深度线性放大。直觉：48 个分支相加，若每个都按满幅初始化，主干方差会爆掉。
- **字节级 BPE，词表 50257**：<span data-fact="paper">不经过任何小写化、分词或 OOV 处理，直接对 UTF-8 字节序列跑 Byte Pair Encoding。字节级基词表只有 256；为避免把 dog、dog.、dog! 各占一个词表位，禁止 BPE 跨字符类别合并（空格例外）。</span>价值是模型能给任意 Unicode 串赋概率，因而能在任何数据集上评测、在多语言文本上训练，词表大小又与 word 级 LM 相当。

模型规格（Table 2）：117M（12 层 / 768 维，即 GPT-1）、345M（24 层 / 1024 维，≈BERT-Large）、762M（36 层 / 1280 维）、1542M（48 层 / 1600 维）。上下文从 512 扩到 1024 token，batch size 512。

### 4.4 WebText 数据

<span data-fact="paper">不用 Common Crawl（数据质量太差，Trinh & Le 2018 自己也承认大量文档"不可理解"），而是爬取 Reddit 上获得至少 3 karma 的出站链接，共 45M 个链接，用 Dragnet + Newspaper 抽正文，去重清洗后得到 800 万文档、40GB 文本；剔除了全部 Wikipedia 页面以避免与评测集撞车。</span>选 Reddit 的逻辑值得注意：3 karma 是"其他人类觉得这内容有趣/有用"的过滤信号，即用社区投票替代人工清洗。这是"数据质量是 zero-shot 多任务的前提"这一判断的第一个落地，也是后来系列工作（GPT-3 的过滤、CommonCrawl 清洗流派）的起点。

### 4.5 一个具体例子走完 Input → Output

以 CoQA 阅读理解为例：输入是「文档七段 + 历史问答对 + 当前问题 + `A:`」拼成的 token 序列（字节级 BPE 编码，≤1024 token）；48 层 Transformer 因果自注意力逐 token 计算；输出位置在 `A:` 之后，贪心解码取概率最高的词作为答案，全程没有任何梯度更新。论文报告此设置下 55 F1（dev），四个有监督基线中三个被追平或超过——那些基线用了 127,000+ 条人工标注问答对做训练。

### 4.6 各任务零样本成绩（Table 3、Table 4 数据）

语言建模（Table 3 摘选，全部零样本、无可逆 detokenizer 之外的适配）：

| 数据集 | 指标 | GPT-2 (1542M) | 之前 SOTA |
|---|---|---|---|
| PTB | PPL | 35.76 | 46.54 |
| WikiText-2 | PPL | 18.34 | 39.14 |
| WikiText-103 | PPL | 17.48 | 18.30 |
| LAMBADA | PPL | 8.63 | 99.80 |
| LAMBADA | ACC | 63.24% | 59.23% |
| CBT-CN | ACC | 93.30% | 85.7% |
| CBT-NE | ACC | 89.05% | 82.3% |
| enwik8 | BPB | 0.93 | 0.99 |
| text8 | BPC | 0.98 | 1.08 |
| 1BW | PPL | 42.16 | 21.80 |

8 个里 7 个刷新 SOTA，唯一例外是 1BW（42.16 vs 21.80），<span data-fact="paper">论文归因于该数据集句子级打乱破坏了长程结构，加上最重的预处理痕迹。</span>

下游任务（均零样本）：Winograd Schema 70.70%（比 Trinh & Le 2018 的 SOTA 高 7 个点）；CoQA 55 F1；Natural Questions 事实问答 4.1% 精确匹配（是最小模型的 5.3 倍，模型最自信的 1% 问题上达 63.1%）；WMT-14 法译英 11.5 BLEU、英译法 5 BLEU；CNN/DailyMail 摘要见下图。

![Figure 1：各任务的零样本性能随模型规模呈对数线性提升（来自论文原文）](./images/figure1_zeroshot.jpg)

这张图是全文最重要的证据：阅读理解、翻译、摘要、问答四条曲线都随参数量单调爬升，且论文第 3 节明确说提升是 log-linear 的——意味着当时还没有出现饱和，更大的模型理应更强。

![Figure 2：Children's Book Test 准确率随模型规模上升，逼近人类水平（来自论文原文）](./images/figure2_cbt.jpg)

CBT 上从 117M 到 1542M，常见名词从 87.65% 到 93.30%、命名实体从 83.4% 到 89.05%，曲线接近人类水平。<span data-fact="paper">论文特别报告了验证集而非测试集，因为发现《丛林之书》在 WebText 里，测试集被污染。</span>

```chart
{ "type": "line", "title": "模型规模与 LAMBADA / PTB 零样本表现", "x": { "label": "模型规模" }, "y": { "label": "LAMBADA 准确率 (%)", "domain": [40, 70] }, "series": [
  { "name": "GPT-2 各规模（Table 3）", "points": [["117M", 45.99], ["345M", 55.48], ["762M", 60.12], ["1542M", 63.24]], "color": "kokikuchinashi", "labels": true }
], "marks": [ { "type": "hline", "y": 59.23, "label": "此前 SOTA 59.23" } ], "caption": "数据来自论文 Table 3：LAMBADA 准确率在 4 个规模上单调上升，762M 已越过此前 SOTA；PTB 困惑度对应地从 65.85 降到 35.76。" }
```

看这条线：每个数量级的参数增长带来约 6–9 个点的稳定爬升，这是"容量是零样本迁移的关键变量"这一论点的直接数值支撑。

```chart
{ "type": "bars", "title": "CNN/DailyMail 摘要：ROUGE F1 对比", "x": { "label": "方法" }, "y": { "label": "ROUGE 平均 F1", "domain": [0, 36] }, "series": [
  { "name": "有监督/启发式基线", "points": [["Bottom-Up Sum", 32.75], ["Lede-3", 31.55], ["Seq2Seq+Attn", 23.99]], "color": "midori" },
  { "name": "GPT-2 零样本", "points": [["GPT-2 TL;DR", 21.4], ["Random-3", 20.98], ["GPT-2 无提示", 15.03]], "color": "kokikuchinashi" }
], "caption": "数据来自论文 Table 4（ROUGE-AVG）。GPT-2 的 TL;DR 提示仅略胜随机选 3 句，去掉提示再掉 6.4 点，但该 6.4 点差值证明了自然语言提示能唤起任务行为。" }
```

![Figure 4：WebText 训练集与测试集困惑度随模型规模同步下降，模型仍未拟合饱和（来自论文原文）](./images/figure4_webtext.jpg)

看这条双曲线：训练与测试损失同步下降、没有分叉，论文用它论证 GPT-2 在 40GB 语料上仍欠拟合——规模扩展还有空间，这是对"继续加参数"最直接的内部证据。

## 5. 相比其他工作的增量

方法层面：架构上几乎无创新（结构仍是 GPT-1），增量在三个"信念级"决定——（1）明确把 $p(\text{output}|\text{input}, \text{task})$ 统一进下一词预测，第一次把零样本多任务作为论文主命题而不是副产品；（2）用社区过滤的 WebText 证明数据质量比数据数量更优先；（3）字节级 BPE 让一个模型覆盖全部 Unicode 文本，评测不再受预处理绑架。实验层面：首次给出零样本性能随参数量 log-linear 上升的跨任务证据（Figure 1），以及首个关于"训练-测试重叠"的系统性 Bloom filter 分析（第 4 节，见第 7 问）。

审稿人核对两条强 claim：其一，"7/8 数据集 SOTA"属实（Table 3），但这些对手是各自独立的专用 LM，不少 SOTA 是小数据集上高度调优的系统，跨模型比较的意义大于公平性；其二，CoQA "匹配或超过 4 个基线中的 3 个"属实，但剩下的 BERT 基线已接近人类 89 F1，55 F1 与有监督上限差距仍然巨大，摘要写法偏向报喜。

## 6. 多个改进中哪个最有效

<span data-fact="paper">论文没有做架构消融</span>——没有单独比较 pre-LN vs post-LN、BPE vs word 级在固定算力下的贡献。论文自己的答案非常明确：**容量是第一变量**。证据有三：四个规模在所有任务上单调改善（Table 3）；最小模型在 NQ 上不超过 1.0% 的"按疑问词返回常见答案"基线，GPT-2 答对率是其 5.3 倍（第 3.8 节）；训练/测试曲线都未饱和（Figure 4）。<span data-fact="infer">据此可以合理推断：架构改动（pre-LN、1/√N 初始化）的贡献是"使 1.5B 能训起来"的使能项，而不是性能来源本身；数据质量（Reddit 过滤）从法译英 11.5 BLEU 这个意外结果看，对"任务演示密度"至关重要，但论文同样没给出与 Common Crawl 对照的同规模实验，两者的相对贡献无法从论文内部分离。</span><span data-fact="prior">后来的 GPT-3（Brown et al., 2020）在几乎相同架构上把参数再放大两个数量级、few-shot 继续大涨，是对"容量主导"结论的外部复证。</span>

## 7. 不足与开放问题

论文自述的局限：（1）<span data-fact="paper">零样本性能"作为研究结果令人兴奋，作为实际应用仍远不可用"</span>，摘要质量按 ROUGE 只略胜随机选句，且常聚焦文章末尾、弄错细节；（2）<span data-fact="paper">数据重叠分析承认 WebText 与各测试集的平均 8-gram 重叠带来"小但一致的收益"（去重叠后 LAMBADA 困惑度 8.6→8.7，准确率 63.2%→62.9%），并发现 1BW 与自家训练集重叠高达 13.2%；</span>（3）仍在欠拟合 WebText，容量-性能曲线未到天花板；（4）CoQA 错误分析显示模型大量依赖"who 问题答人名"这类检索式启发。

审稿人视角的额外质疑：第一，"多任务"的边界没有定义——写像样的新闻续写算不算一个任务？任务清单是评测时选的，存在选择性报告空间。第二，任务条件化完全靠 prompt 形式，零样本成绩对提示写法（如摘要的 `TL;DR:` 值 6.4 个 ROUGE 点）极度敏感，论文没有系统性研究提示敏感性。第三，WebText 的 Reddit 来源带有英文/西方互联网的人口学偏差，论文未讨论。第四，训练这一规模的模型对机器学习系统滥用风险的影响，论文只在结论处一笔带过；<span data-fact="prior">OpenAI 后来以"滥用风险"为由采取分阶段发布权重（先 117M/345M，2019 年 8 月放出 774M，11 月放出全部 1.5B），这是 AI 模型负责任发布讨论的起点之一。</span>

## 参考

- Radford, A. et al. Language Models are Unsupervised Multitask Learners. OpenAI, 2019.
- Radford, A. et al. Improving Language Understanding by Generative Pre-Training. OpenAI, 2018（GPT-1，基线与架构来源）.
- Devlin, J. et al. BERT. NAACL 2019（微调范式的对照面）.
- Brown, T. et al. Language Models are Few-Shot Learners. NeurIPS 2020（本论文路线的后续放大）.
- Hill, F. et al. The Children's Book Test. ICLR 2016；Paperno, D. et al. The LAMBADA dataset. ACL 2016（长程依赖评测）.
