---
title: "GPT-3：语言模型是小样本学习者"
slug: gpt-3-2020
parent: llm
link: https://arxiv.org/abs/2005.14165
venue: NeurIPS 2020
date: 2026-11-30
authors: Tom B. Brown、Benjamin Mann、Nick Ryder 等 31 人（OpenAI；其中 Jared Kaplan 兼具 Johns Hopkins University 隶属）
tags: [LLM, in-context learning, scaling laws, few-shot learning]
summary: "训练 175B 参数的自回归语言模型 GPT-3，证明不给任何梯度更新、只在输入里放几个示例（in-context learning）就能完成大量 NLP 任务：TriviaQA few-shot 71.2% 超过闭卷微调 SOTA，LAMBADA few-shot 86.4% 大幅刷新 SOTA；同时发现性能随参数量、数据量、算力呈平滑幂律。"
---

## 论文信息

- **论文地址**：<https://arxiv.org/abs/2005.14165>
- **代码地址**：[GitHub · openai/gpt-3](https://github.com/openai/gpt-3)（<span data-fact="paper">仅包含少量 API 调用样例</span>；<span data-fact="paper">模型权重从未开放下载，模型只能通过 OpenAI 的 API 访问</span>）
- **项目主页**：未单独提供（OpenAI 早年博客 <https://openai.com/index/gpt-3-applications/> 现已返回 404，无法访问；见上方代码仓库）
- **作者与机构**：Tom B. Brown、Benjamin Mann、Nick Ryder 等 31 人（OpenAI）；其中 Jared Kaplan 兼具 Johns Hopkins University（约翰斯·霍普金斯大学）隶属。OpenAI（OpenAI LP，旧金山）是 2015 年成立的人工智能研究公司，此前已发布 GPT-2（15 亿参数语言模型）和 Scaling Laws 研究，GPT-3 是其 GPT 系列的第三代。<span data-fact="prior">Kaplan 当时在约翰斯·霍普金斯大学从事理论物理研究，其参与的《Scaling Laws for Neural Language Models》正是本文确定训练配置的依据（论文引用文献 [57]）。</span>

> **审稿人速览**：把 175B 参数的语言模型直接当任务求解器用——不微调、不更新梯度，把几个示例拼进 2048 token 的上下文里做一次前向。最关键的数字：TriviaQA few-shot 71.2%，超过同设定下所有微调模型；人类判别 GPT-3 生成的 200 词新闻的准确率只有 52%，几乎等于瞎猜（50%）。最大疑点：任务示例和测试集都来自同一个训练集分布，某些基准（如 PIQA）存在训练-测试数据重叠，论文自己承认部分结果可能被"污染"抬高。

## 1. Research Problem

2018 到 2020 年初，NLP 的标准范式是「预训练 + 微调」：BERT、RoBERTa、T5 这类模型先在大语料上预训练，再针对每个下游任务用几千到几十万条标注数据更新权重。这条路线有两个根本代价。<span data-fact="paper">第一，每个任务都要单独训练，数据标注和训练本身都贵；第二，微调让模型在窄分布上过拟合，模型难以利用自身学到的宽泛能力。</span>人类只需要零个、一个或几个例子就能学会一个新任务，模型却要成千上万个，这个差距说明当时的模型并没有真正「学会任务」。

问题难在机制层面：<span data-fact="paper">微调更新的是权重，而任务相关的知识可能早已在预训练里，重复训练既浪费又引入窄分布过拟合的风险。</span>能不能让一个模型只靠推理时的文本交互来执行任务——零个示例给指令、一个示例给格式、几个示例给规律，全程一次梯度更新都不做？这就是本文提出的 zero-/one-/few-shot 评测设定。

<span data-fact="paper">回答这个问题需要同时具备两个此前都不存在的条件：一个足够大、在大规模多样语料上训练过的模型（175B 参数，此前最大非稀疏语言模型的 10 倍），以及一套系统的 20 多个数据集的评测。</span>价值是显而易见的：如果成立，新任务的成本从「标注数据 + 训练」降到「写几句提示词」，任何一个终端用户都可以通过 API 直接使用模型的能力。

## 2. Prior Work

GPT 系列自身是直接的前驱。<span data-fact="paper">GPT-1（2018）证明生成式预训练 + 微调有效；GPT-2（2019）展示零样本任务迁移，在 WebText 上训练 15 亿参数模型后，不用微调就能在翻译、问答等任务上拿到非平凡结果。</span>但 GPT-2 的零样本性能与微调模型差距很大，且作者只观察到了现象、没有系统解释。

少样本学习（few-shot learning）本身是旧概念。<span data-fact="paper">匹配网络、MAML、RL2 这些方法都在探索"快速适应新任务"，通常靠梯度更新或循环网络隐状态在任务内传递信息。</span>与 GPT-3 结构上最接近的是 RL2：<span data-fact="paper">内循环靠激活值跨时间步计算完成适应、不更新权重，外循环（这里是语言模型预训练）更新权重并隐式学到适应能力。</span>差别在于 GPT-3 把"任务描述 + 示例"全部编码为文本序列，靠纯 Transformer 的前向传播完成内循环。

尺度方向的已有结论是 Kaplan 等的 Scaling Laws：<span data-fact="prior">验证损失随参数量、数据量、算力呈平滑幂律下降，且在数据充足的前提下大模型的损失外推是可预测的。</span>这条经验规律让 OpenAI 敢于直接训一个 175B 的模型——行为可以先在小模型上验证再外推。

这些工作合起来仍留了一个缺口：没有人验证过「不更新权重」的少样本能力会随规模增长到什么程度，是否真能追上用大量标注数据微调的模型。

## 3. Core Intuition

核心直觉一句话：<span data-fact="paper">预训练让模型在大规模文本上反复见到"同一序列内重复出现的模式"，它因此在训练时被迫学会了从上下文里识别并执行任务——本文把这个能力显式地用作任务接口。</span>论文称这种内循环 / 外循环结构为 meta-learning：外循环是预训练（学技能和模式识别），内循环是推理时对当前任务的快速适应或识别，内循环的具体机制叫 in-context learning（上下文学习）。

具体到序列层面：语言建模的训练目标会迫使模型在一段长文本里处理重复的子任务结构（比如一份问答文档里前几题的问法暗示了后几题的格式）。<span data-fact="paper">训练语料足够大（300B token）时，"从上下文中的示例推断任务并执行"本身就成了被强化训练的技能。</span>

![Figure 1.1：meta-learning 的内外循环结构，语言建模训练中序列内重复的子任务结构（来自论文原文）](./images/metalearning.jpg)

看图中的下半部分：一条训练序列里出现了成对的问答模式，模型要预测后面的答案就必须利用前面几对的规律。这张图是机制的示意（论文自述序列并非真实训练数据的样子），它说明的是：语言建模目标天然包含"在序列内学习"的压力。

第二个直觉：任务规格（task specification）的传递方式变了。传统微调把任务信息写进权重；GPT-3 把任务信息写进输入文本。<span data-fact="paper">zero-shot 只给自然语言指令，one-shot 给一个示例，few-shot 把 10 到 100 个示例塞进 2048 token 的上下文窗口。</span>信息越多，模型对任务的识别越准——这就是三种设定的本质区别。

```chart
{ "type": "bars", "title": "三种设定在 TriviaQA 上的准确率（%）",
  "caption": "数据来自论文 Table 3.3。few-shot 71.2% 超过同设定（闭卷）微调的 T5-11B+SSM 的 60.5%，说明不需要梯度更新的示例也能超过微调。",
  "y": { "label": "准确率 %" },
  "series": [
    { "name": "GPT-3 Zero-Shot", "points": [["Zero-Shot", 64.3]], "color": "usugaki" },
    { "name": "GPT-3 One-Shot", "points": [["One-Shot", 68.0]], "color": "kanzo" },
    { "name": "GPT-3 Few-Shot", "points": [["Few-Shot", 71.2]], "color": "kokikuchinashi", "labels": true },
    { "name": "T5-11B+SSM 微调（闭卷）", "points": [["Few-Shot", 60.5]], "color": "tokiwa" }
  ] }
```

看橙色列：仅靠上下文里的示例，不更新一个参数，就能超过用大量标注数据微调的 11B 模型。这是全文最强的证据之一。

## 4. Method

### 4.1 整体 Pipeline

```chart
{ "type": "flow", "title": "GPT-3 的训练与少样本评测流程",
  "caption": "训练外循环一次性完成；评测时只有前向传播，没有任何梯度更新。橙色为本文的核心设定。",
  "nodes": [
    { "id": "data", "label": "混合语料", "sub": "过滤 CC 等 300B token", "col": 0 },
    { "id": "pretrain", "label": "自回归预训练", "sub": "175B 参数 96 层", "col": 1, "color": "kokikuchinashi" },
    { "id": "prompt", "label": "拼装提示", "sub": "指令 + K 个示例", "col": 2, "color": "kokikuchinashi" },
    { "id": "forward", "label": "单次前向", "sub": "2048 token 上下文", "col": 3 },
    { "id": "answer", "label": "补全即答案", "sub": "零梯度更新", "col": 4 }
  ],
  "edges": [["data", "pretrain"], ["pretrain", "prompt"], ["prompt", "forward"], ["forward", "answer"]] }
```

![Figure 2.1：zero-shot、one-shot、few-shot 与传统微调的对比（来自论文原文）](./images/pipeline.jpg)

图中最上面一行是传统微调（更新权重），下面三行是本文研究的三种设定（只做前向传播）。差别一目了然：任务信息从"训练进权重"变成了"写在输入里"。

### 4.2 模型与架构

<span data-fact="paper">GPT-3 沿用 GPT-2 的架构（改进的初始化、pre-normalization、可逆 tokenization），唯一改动是注意力模式：交替使用稠密注意力和局部带状稀疏注意力（类似 Sparse Transformer），以降低超大模型的注意力开销。</span>最大模型的规格全部来自论文 Table 2.1：<span data-fact="paper">175B 参数，$n_{\text{layers}}=96$ 层，$d_{\text{model}}=12288$ 维，$n_{\text{heads}}=96$ 个注意力头，每头 $d_{\text{head}}=128$ 维，上下文窗口 $n_{\text{ctx}}=2048$，batch size 3.2M token，学习率 $0.6\times10^{-4}$，全部 8 个规模的模型都训练了 300B token。</span>8 个模型从 125M（GPT-3 Small）到 175B 跨三个数量级，用于做规模扫描。

训练目标就是标准语言建模。对参数为 $\theta$ 的模型，训练损失：

$$\mathcal{L}(\mathcal{D}) = -\sum_{x \in \mathcal{D}}\sum_{i} \log p(x_i \mid x_{<i};\ \theta)$$

逐符号解释：$\mathcal{D}$ 是训练语料（过滤后的 Common Crawl、WebText2、两套书籍语料和英文 Wikipedia 的混合，<span data-fact="paper">混合权重不与数据量成正比，高质量数据被过采样，例如 Wikipedia 只占 token 总量 0.6% 却占训练混合的 3%，训练 300B token 时被重复约 3.4 遍</span>）；$x$ 是语料里的一条序列；$x_i$ 是序列第 $i$ 个位置的 token；$x_{<i}$ 是它之前的全部 token（受 2048 窗口限制）；$p(\cdot \mid \cdot;\theta)$ 是模型给出的下一个 token 条件概率分布；两个 $\sum$ 分别表示对所有序列、所有位置求和；负号加对数把"最大化下一个 token 的概率"变成最小化损失。直觉：模型每读到一个位置都要押注下一个词，押错了罚 $-\log p$，押对罚 0。例如序列开头是「法国的首都是」，若模型给「巴黎」的概率是 0.8，这一项损失就是 $-\log 0.8 \approx 0.22$。

### 4.3 少样本评测：无梯度更新

给定一个任务，评测时构造的输入是 $K$ 个示例加一个真实问题的拼接。设 $\text{demo}_j = (c_j, a_j)$ 为第 $j$ 个（上下文，答案）示例对，$q$ 为测试问题，模型要计算的是：

$$p(a \mid \text{demo}_1\text{demo}_2\cdots\text{demo}_K\ q;\ \theta)$$

逐符号解释：$a$ 是候选答案（生成任务）或各选项的得分依据（分类任务）；$\text{demo}_j$ 中 $j$ 从 1 取到 $K$，$K$ 是示例个数，<span data-fact="paper">zero-shot 时 $K=0$ 只给自然语言指令，one-shot 时 $K=1$，few-shot 时 $K$ 通常在 10 到 100 之间，上限由 2048 的上下文窗口决定</span>；分号后的 $\theta$ 值得强调——它是预训练结束后的固定值，整个评测过程中不变，没有任何梯度、优化器或反向传播参与；$\mid$ 右边整体就是模型看到的提示文本。直觉：模型把前面 $K$ 组问答当作"本次会话的规则"，续写时自然遵守。例：$K=3$ 时提示是三组「Q:……A:……」加一个新问题，模型按同样的格式续写答案。<span data-fact="paper">分类任务用多选打分：分别计算每个选项作为续写时的概率并归一化，取最高者为预测。</span>

### 4.4 一个具体例子：三位数加法

Input（few-shot 提示）：「Q: 48 plus 76 is? A: 124. Q: 123 plus 456 is? A: 579. …… Q: 352 plus 479 is?」→ Processing：一次前向，模型按上文格式续写 → Output：「831」。正确与否和真实答案比对。<span data-fact="paper">Table 3.9 的结果：两位数加法 few-shot 100%、三位数 80.4%、四位数 25.5%、五位数 9.3%，呈现清晰的数量级衰减。</span>

```chart
{
  "type": "bars",
  "title": "GPT-3 175B 的少样本算术准确率随位数衰减（Table 3.9）",
  "x": { "label": "操作数的位数（加法 / 减法）" },
  "y": { "label": "准确率（%）", "domain": [0, 110] },
  "series": [
    { "name": "加法", "color": "kokikuchinashi", "points": [["2 位", 100.0], ["3 位", 80.4], ["4 位", 25.5], ["5 位", 9.3]] },
    { "name": "减法", "color": "tokiwa", "points": [["2 位", 98.9], ["3 位", 94.2], ["4 位", 26.8], ["5 位", 9.9]] }
  ],
  "caption": "数据来自论文 Table 3.9 的 few-shot 列。两位数全对，五位数不到 10%：模型学到的是一部分竖式规则，而不是可靠的算法。"
}
```

同一位数的减法比加法略准，但两条线一起从三位数开始塌陷。

![Figure 3.5：算术任务准确率随模型规模的变化，few-shot 曲线随规模增长最快（来自论文原文）](./images/arithmetic_scale.jpg)

图中横轴是模型参数量，纵轴是准确率：小模型停在随机水平，橙色 few-shot 曲线只在 13B 以上才起飞——这是"上下文学习能力依赖规模"的直接证据。

### 4.5 训练配置：规模优先于数据量

<span data-fact="paper">基于 Scaling Laws 的分析，作者刻意"用大模型配少 token"：GPT-3 2.7B 的参数量几乎是 RoBERTa-Large（355M）的 10 倍，但两者预训练算力都约 50 petaflop/s-days，因为大模型的 token 数被有意减少（Figure 2.2）。</span>这是本文对"算力怎么花"的一个立场：同样的算力预算，更大模型 + 更少 token 的组合更划算。

![Figure 2.2：各模型预训练总算力对比，大模型并未按参数比例增加 token（来自论文原文）](./images/compute_pareto.jpg)

看图里纵轴的对数刻度：参数量跨三个数量级，总算力却都压在 $10^{21}$ 到 $10^{23.5}$ FLOPs 这个窄带内。

## 5. 相比其他工作的增量

方法层面的新增有三点。第一，<span data-fact="paper">把"从上下文文本里读任务"确立为通用任务接口：同一个模型、同一种调用方式覆盖翻译、问答、常识推理、算术、词汇造句等 20 多个任务，取代"一任务一微调"。</span>第二，<span data-fact="paper">术语体系的厘清：用 meta-learning 描述内外循环的整体结构，用 in-context learning 指内循环机制，再按示例数细分为 zero-/one-/few-shot，并刻意让术语对"模型是学会新任务还是只识别训练里见过的模式"保持不可知。</span>第三，175B 级别的训练本身，包括交替稠密与带状稀疏注意力在 96 层上的工程落地。

实验层面的新增是规模扫描本身：<span data-fact="paper">8 个模型 × 3 种设定 × 20 多个数据集，验证了损失幂律（Figure 3.1）继续向下延伸两个数量级仍然成立，且下游任务准确率同样随规模平滑上升。</span>

审稿人核对两个强 claim。其一，"TriviaQA 超过微调 SOTA"：Table 3.3 显示 few-shot 71.2% 对比闭卷微调最好成绩 60.5%（T5-11B+SSM），成立，但<span data-fact="paper">必须注意限定词"闭卷"——开放检索的 RAG 达 68.0%，而这篇论文里 GPT-3 没有检索能力</span>，超出闭卷设定的整体 SOTA 仍不存在。其二，"SuperGLUE 接近 BERT-Large"：Table 3.8 给出 GPT-3 few-shot 总分 71.8，确实压过微调 BERT-Large 的 69.0，但距微调 SOTA 的 89.0 还差 17 分，<span data-fact="paper">同一组实验里的 ARC（中学考试选择题）差距更大，论文原文写的是「仍落后 SOTA 45%」</span>，摘要层面"some tasks competitive with SOTA"的说法不应被读成"全面接近 SOTA"。另外 <span data-fact="paper">论文第 4 章自测了数据污染：多数数据集影响可忽略，但 PIQA 等少数任务上训练-测试重叠明显，结果可能被抬高</span>——PIQA 的分数旁标了星号提醒

```chart
{
  "type": "bars",
  "title": "SuperGLUE 总分：不微调的 GPT-3 与微调模型（Table 3.8）",
  "x": { "label": "模型与训练方式" },
  "y": { "label": "SuperGLUE 总分", "domain": [0, 100] },
  "series": [
    { "name": "GPT-3 175B（few-shot，不更新权重）", "color": "kokikuchinashi", "points": [["GPT-3\nfew-shot", 71.8]] },
    { "name": "微调的模型", "color": "tokiwa", "points": [["BERT-Large\n微调", 69.0], ["当时最优\n微调", 89.0]] }
  ],
  "caption": "数据来自论文 Table 3.8。只给几个示例的 GPT-3 刚过 BERT-Large，离微调最优还差 17 分左右。"
}
```
。

## 6. 多个改进中哪个最有效

本文没有传统意义上的消融（每个组件都是必要条件），最接近消融的是两条规模扫描。第一条：<span data-fact="paper">模型规模。Figure 3.8 显示 SuperGLUE 得分同时随模型规模和示例数 K 上升，且 few-shot 曲线随规模增长最快——小模型加示例几乎无收益，大模型加示例收益陡峭；论文据此总结"更大的模型更擅长 in-context learning"。只要每任务少于 8 个示例，GPT-3 就能在 SuperGLUE 总分上超过微调 BERT-Large。</span>

![Figure 3.8：SuperGLUE 得分随模型规模与上下文示例数 K 的变化（来自论文原文）](./images/superglue_scale.jpg)

看图中同一列内三条曲线的纵向间距：示例越多分数越高；再看跨列的趋势：同样的间距在 175B 上被显著拉大。规模和示例数的收益是相乘的。

第二条：<span data-fact="paper">数据质量对few-shot 的影响通过 Table 2.2 的混合权重间接体现（高质量子语料过采样），但论文没有做"去掉某类数据重训"的对照，这属于实验设计的空缺。</span>

综合判断：真正起决定作用的是"参数规模 × 预训练数据多样性"这个组合本身，in-context 接口只是把已被预训练塑造出的能力暴露出来的开关。<span data-fact="infer">若只有接口没有 175B 规模，Figure 3.5、3.8 里小模型的平坦曲线说明该接口本身几乎不产生能力。</span>

## 7. 不足与开放问题

论文自述的局限。其一，<span data-fact="paper">少数任务上 few-shot 仍严重挣扎：自然语言推理（NLI）、某些阅读理解任务、QuAC 对话，以及五位数算术（9.3%）；HellaSwag few-shot 79.3% 也低于微调 SOTA 的 85.6%。</span>其二，<span data-fact="paper">Common Crawl 训练带来数据污染问题：论文开发了系统的重叠检测工具，发现多数数据集影响小，但承认少数任务（如 PIQA）可能被抬高。</span>其三，<span data-fact="paper">生成新闻文章的人类判别准确率仅 52%（对比故意做差的控制模型的 86%），作者明确讨论了滥用风险、性别 / 种族 / 宗教偏见与巨额能耗（论文自述 175B 模型预训练消耗数千 petaflop/s-days 算力）。</span>其四，<span data-fact="paper">few-shot 仍需要少量任务特定数据，且上下文窗口 2048 限制了能塞下的示例数，文本效率也低：所有示例必须在每次前向时重新处理，成本与 token 数成正比。</span>

审稿人视角的额外质疑。第一，因果解释缺位：论文刻意回避了"模型在推理时究竟学到了新任务还是只是检索了训练分布内的模式"（原文用 'pattern recognition' 一词带过），<span data-fact="infer">这留下一个至今仍在争论的问题——in-context learning 到底是学习还是记忆。</span>第二，评测集与训练语料同源的互联网数据天然纠缠，即便排除字面重叠，任务格式与风格也可能泄漏，<span data-fact="guess">污染对"few-shot 增长曲线"（而不仅是绝对分数）的影响论文没有量化。</span>第三，人类评测新闻判别时（52% vs 53% 的"几乎无法区分"），评判者的激励与认真程度直接影响结果，<span data-fact="paper">论文自己报告了参与者正确率分布的宽区间（49%–54%）</span>，把它当作"生成质量达到人类水平"的证据偏乐观。第四，未与微调路线正面比较：GPT-3 理论上可以微调，但论文留待未来工作，<span data-fact="guess">这使得"few-shot 已够用"与"few-shot + 微调会更好"两个结论都缺乏对照。</span>

## 参考

- Brown, T. B. et al. *Language Models are Few-Shot Learners*. NeurIPS 2020. <https://arxiv.org/abs/2005.14165>
- Radford, A. et al. *Language Models are Unsupervised Multitask Learners*（GPT-2）. 2019.
- Kaplan, J. et al. *Scaling Laws for Neural Language Models*. 2020.
- Snell, J. et al. *Matching Networks for One Shot Learning*. NeurIPS 2017；Finn, C. et al. *MAML*. ICML 2017；Duan, Y. et al. *RL2*. 2016.
- 官方仓库（仅样例，无权重）：<https://github.com/openai/gpt-3>
