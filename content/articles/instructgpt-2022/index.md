---
title: "InstructGPT：用人类反馈让语言模型听懂指令"
slug: instructgpt-2022
parent: llm
link: https://arxiv.org/abs/2203.02155
venue: NeurIPS 2022
date: 2026-11-30
authors: Long Ouyang、Xu Jiang、Diogo Almeida 等（OpenAI）
tags: [RLHF, 对齐, 指令跟随, GPT-3]
summary: "GPT-3 只会续写文本，不会 reliably 听指令。OpenAI 用三步法——监督微调、奖励模型、PPO 强化学习——把 1.3B 的模型调到比 175B GPT-3 更受人类偏好，人类偏好胜率 85%，幻觉率从 41% 降到 21%，而对齐成本只有预训练的约 1/60。"
---

## 论文信息

- **论文地址**：<https://arxiv.org/abs/2203.02155>
- **代码地址**：未开源（截至 2026-11-30，OpenAI 未发布官方训练代码与模型权重；社区存在非官方复现，例如 Hugging Face TRL 库里的示例实现，非官方）
- **项目主页**：未单独提供；OpenAI 的官方发布博客是 [Aligning language models to follow instructions](https://openai.com/index/instruction-following/)（博客，不是项目主页）
- **作者与机构**：Long Ouyang、Xu Jiang、Diogo Almeida 等（OpenAI）。OpenAI（OpenAI, Inc.）是一家位于旧金山的 AI 研究公司，GPT-3 即出自其手<span data-fact="prior">；论文脚注写明本文是 OpenAI Alignment（对齐）团队的联合项目，Ryan Lowe、Jan Leike 为团队负责人，Paul Christiano 后来创立了 Alignment Research Center，Amanda Askell 加入 Anthropic</span><span data-fact="paper">（论文首页脚注自述）</span>。

> **审稿人速览**：把「预测下一个词」和「听懂用户想要什么」这两件事分开：先用 13k 条标注员示范做 SFT，再用 33k 组人类排序训 6B 奖励模型，最后用 PPO 加 KL 惩罚做强化学习。最关键的数字：1.3B InstructGPT 的输出比 175B GPT-3 更受标注员偏好，175B 版本对 GPT-3 的胜率 85±3%。最大疑点：一切评估都由同一批训练标注员及其同事执行，「对齐到人类意图」实际是对齐到约 40 位承包标注员的偏好，且奖励模型过优化的风险只能靠 KL 惩罚压制。

## 1. Research Problem

GPT-3 这类大模型的训练目标是预测互联网文本的下一个词，这个目标本身并不包含「有帮助、诚实、无害」（helpful, honest, harmless, 3H）<span data-fact="paper">。论文开篇即指出：模型变大并不能自动让它更听用户的话——175B 的 GPT-3 会编造事实、输出有害内容、干脆无视指令，这在论文的语言里叫「目标错位」（misaligned）</span><span data-fact="paper">。</span>

这个问题难的根源在于：3H 是无法写成一个可微损失函数的目标。你没法在预训练目标里加一项「不要瞎编」。指令跟随的另一条路——在公开 NLP 数据集上加指令做多任务微调（FLAN、T0）<span data-fact="prior">——依赖已有基准任务，而真实用户的诉求（写故事、头脑风暴、改写）大量不在任何公开数据集里</span><span data-fact="paper">。</span>

解决它的价值非常直接<span data-fact="paper">：当时 OpenAI API 已被数百个应用使用，把模型对齐到用户意图意味着产品可用性的跃升。这篇论文也就是 ChatGPT 的方法论原型</span><span data-fact="prior">。</span>

## 2. Prior Work

<em>RLHF 路线。</em><span data-fact="prior">Christiano et al. 2017 最早提出用人类偏好做奖励来训练强化学习策略，起初用在机器人和 Atari 上；Ziegler et al. 2019、Stiennon et al. 2020 把它搬到大语言模型上，用于文风续写和摘要任务——摘要模型能生成更符合人类偏好的摘要</span><span data-fact="paper">。但这些都限定在单一任务域，没有人验证过 RLHF 能否在「任意自然语言任务」这个宽分布上工作，也没人知道它和 100 倍参数量的收益孰大。</span>

<em>跨任务泛化路线。</em><span data-fact="prior">FLAN（Wei et al. 2021）、T0（Sanh et al. 2021）在大量公开 NLP 数据集上加自然语言指令做多任务微调，确实提升了 held-out 任务的零样本表现</span><span data-fact="prior">。局限在机制层面很清楚：这些数据集为了能用自动指标评测，天然偏向分类和问答，开放式生成任务覆盖极少<span data-fact="paper">——论文统计 API 真实 prompt 里分类+问答只占约 18%，开放式生成与头脑风暴约占 57%</span><span data-fact="paper">。</span></em>

<em>行为修改路线。</em><span data-fact="prior">还有用价值定向数据集微调（Solaiman & Dennison 2021）、预训练数据过滤（Ngo et al. 2021）等抑制有害输出的方法，属于点状修补，没有一个统一的「跟随用户意图」的训练信号。</span>

## 3. Core Intuition

核心想法一句话：<strong>人类偏好本身就是可用的训练信号——让一个模型学会「预测人更偏爱哪个输出」，再让策略模型去最大化这个预测分数。</strong> 标注员不需要写出标准答案（那是示范数据的昂贵之处），只需要比较两个输出哪个更好，而排序比写作便宜得多、也更容易规模化。

直觉上这是把「对齐」拆成一个代理问题：3H 不可微，但「人类更喜欢哪个回答」可以转成一个标量分数（奖励模型），对分数做梯度上升是标准 RL 技术。风险也随之而来：<span data-fact="paper">奖励模型只是人类偏好的有损压缩，无限度地最大化它会得到「奖励模型喜欢但人类不喜欢」的输出，即奖励过优化（reward overoptimization）——论文靠对 SFT 模型的逐 token KL 惩罚来压制这一点</span><span data-fact="paper">。</span>

```chart
{ "type": "line", "title": "奖励模型过优化：越训越偏（示意）",
  "x": { "label": "PPO 训练推进（KL 距离增大）", "domain": [0, 10] },
  "y": { "label": "奖励（任意单位）", "domain": [0, 100] },
  "series": [
    { "name": "RM 打分", "points": [[0,10],[2,42],[4,62],[6,76],[8,86],[10,94]], "color": "kokikuchinashi" },
    { "name": "真实人类偏好（gold）", "points": [[0,10],[2,40],[4,55],[6,61],[8,58],[10,52]], "color": "tokiwa" }
  ],
  "marks": [ { "type": "point", "x": 6, "y": 61, "label": "人类偏好峰值", "color": "tokiwa", "dy": -14 } ],
  "caption": "趋势示意：奖励模型分数持续上涨，但真实人类偏好先升后降——RM 是有损代理，PPO 一味最大化它就会过优化，InstructGPT 用 KL 惩罚把策略钉在 SFT 模型附近以推迟这个拐点。" }
```

这张示意图解释了后文公式里所有「约束」的由来：KL 惩罚项、pretraining mix，本质都是在问「还能多信奖励模型几分」。

## 4. Method

### 4.1 整体 Pipeline

```chart
{ "type": "flow", "title": "RLHF 三步法",
  "nodes": [
    { "id": "gpt3", "label": "预训练 GPT-3", "sub": "1.3B / 6B / 175B", "col": 0 },
    { "id": "sft", "label": "SFT", "sub": "13k 条标注员示范", "col": 1, "color": "kokikuchinashi" },
    { "id": "rm", "label": "奖励模型 6B", "sub": "33k prompt 的人类排序", "col": 2, "color": "kokikuchinashi" },
    { "id": "ppo", "label": "PPO 微调", "sub": "31k prompt + KL 惩罚", "col": 3, "color": "kokikuchinashi" },
    { "id": "out", "label": "InstructGPT", "sub": "PPO-ptx", "col": 4 }
  ],
  "edges": [["gpt3","sft"],["sft","rm"],["sft","ppo"],["rm","ppo"],["ppo","out"]],
  "caption": "按论文 Figure 2 重绘（配色为本文标注）。橙色为三个训练阶段；RM 输出的标量奖励作为 PPO 的奖励信号，PPO 模型初始化自 SFT 模型。" }
```

三个阶段的数据来源是三类数据集，prompt 主要来自用户提交给 OpenAI API Playground 的真实请求（按用户 ID 切分训练/验证/测试集、过滤 PII、每用户限 200 条），辅以标注员自写的 prompt（Plain / Few-shot / User-based 三种）<span data-fact="paper">：SFT 集 13k 条训练 prompt（附标注员示范答案）、RM 集 33k 条（附人类对模型输出的排序）、PPO 集 31k 条（只有 prompt，无人类标签）</span><span data-fact="paper">。数据 96% 以上是英文。</span>

标注员是关键基础设施<span data-fact="paper">：约 40 名来自 Upwork 和 Scale AI 的承包标注员，经筛选测试选出（考察对敏感话题的辨别）；训练期标注员之间互相一致率 72.6±1.5%，held-out 标注员 77.3±1.3%</span><span data-fact="paper">。

### 4.2 奖励模型：把排序变成损失

标注员一次看同一个 prompt 下 $K=4$ 到 $9$ 个模型输出并给出全排序，一个 prompt 产出 ${K\choose 2}$ 个两两比较对<span data-fact="paper">。直接把这些比较对打散成一个数据集会过拟合（每个输出会被用 $K-1$ 次），所以论文把一个 prompt 的全部比较对当一个 batch 元素训练。损失函数（论文式 1）：</span>

$$\operatorname{loss}(\theta)=-\frac{1}{{K\choose 2}}\,E_{(x,y_w,y_l)\sim D}\Big[\log\big(\sigma\big(r_\theta(x,y_w)-r_\theta(x,y_l)\big)\big)\Big]$$

逐符号解释：

- $\theta$：奖励模型的参数；RM 从 SFT 模型初始化、去掉最后的 unembedding 层，输入 prompt 加回复，输出一个标量。论文只用 6B 的 RM——175B RM 训练不稳定，不适合当 PPO 的价值函数初始化<span data-fact="paper">。
- $x$：prompt；$y_w$ / $y_l$：一对输出中人类偏好（win）与不偏好（lose）的那个。
- $r_\theta(x,y_w)-r_\theta(x,y_l)$：两个输出奖励之差，差越大说明模型对「人更喜欢谁」越自信。
- $\sigma(\cdot)$：sigmoid，把差值压到 0 到 1 之间，可解释为「$y_w$ 被偏好的概率」。
- $\log$：对数似然，正确对的差值越大损失越小；外面取负号把最大化似然变成最小化损失。
- $\frac{1}{{K\choose 2}}E_{(x,y_w,y_l)\sim D}$：对数据集 $D$ 中所有比较对取平均，${K\choose 2}$ 是每个 prompt 的组合数（$K=9$ 时 36 对）。

直觉小例子：$K=4$ 时某个 prompt 下标注员把输出 A 排第一、D 排最后，则产生 6 个比较对；训练初期 $r(A)-r(D)$ 可能是负数，$\sigma$ 后小于 0.5，损失很大；训练后 $r(A)-r(D)$ 拉开到 4 以上，$\sigma(4)\approx 0.98$，损失趋于 0。另外由于该损失对奖励整体平移不变，训练前给 RM 输出加一个 bias 偏置，把标注员示范的平均得分归一到 0<span data-fact="paper">。最终 RM 在 held-out 标注员上的偏好预测准确率为 69.6±0.9%（训练标注员上 72.4±0.4%）</span><span data-fact="paper">。</span>

### 4.3 PPO：最大化奖励但别走远

环境是 bandit：随机来一个 prompt，策略生成回复，RM 打分，回合结束<span data-fact="paper">。PPO-ptx 的目标函数（论文式 2）：</span>

$$\operatorname{objective}(\phi)=E_{(x,y)\sim D_{\pi_\phi^{RL}}}\Big[r_\theta(x,y)-\beta\log\big(\pi_\phi^{RL}(y|x)/\pi^{SFT}(y|x)\big)\Big]+\gamma\,E_{x\sim D_{\text{pretrain}}}\big[\log(\pi_\phi^{RL}(x))\big]$$

逐符号解释：

- $\pi_\phi^{RL}$：被训练的 RL 策略（参数 $\phi$，由 SFT 模型初始化）；$\pi^{SFT}$：固定的监督微调模型。
- $r_\theta(x,y)$：奖励模型给 prompt $x$ 下回复 $y$ 的打分，第一项就是「尽量拿高分」。
- $\log\big(\pi_\phi^{RL}(y|x)/\pi^{SFT}(y|x)\big)$：当前策略与 SFT 模型对该回复的对数概率比，逐 token 求和后作为 KL 惩罚，从奖励里减去——策略偏离 SFT 越远罚越重，防止奖励模型被钻空子（系数 $\beta=0.02$<span data-fact="paper">）。</span>
- 第二项：$x$ 从预训练分布 $D_{\text{pretrain}}$ 采样时，最大化策略的对数似然，即把预训练梯度按系数 $\gamma=27.8$<span data-fact="paper">混进 PPO 梯度，用于缓解在 SQuAD、DROP、HellaSwag、WMT15 英法翻译等公开 NLP 数据集上的回退（alignment tax）。PPO 模型取 $\gamma=0$；论文另有实验表明混预训练梯度比单纯调大 $\beta$ 更有效——调大 KL 系数会显著压低验证奖励且救不回 DROP/SQuAD</span><span data-fact="paper">。</span>
- 价值函数从 RM 初始化（6B），PPO clip 比率 0.2，共训练 256k 个回合<span data-fact="paper">。</span>

### 4.4 一个例子走完全程

![InstructGPT 三步法示意图（论文 Figure 2）](./images/pipeline.jpg)

图里 Step 2 的 A–D 四个方块就是同一个 prompt 的四个模型输出，标注员把它们排序。走一个具体例子：用户提交「写一只聪明的青蛙的短故事」。（1）该 prompt 进 SFT 集，标注员写出理想回答，GPT-3 在上面做 16 个 epoch 的监督微调（验证损失 1 个 epoch 后就过拟合，但训得更久 RM 分数和人类偏好仍继续涨）<span data-fact="paper">；（2）微调后的模型对同一个 prompt 采样 9 个故事，标注员排出优劣，RM 学会给故事打分；（3）PPO 用更多此类 prompt 生成故事，RM 打分，策略在 KL 约束下向高分漂移。输出即 InstructGPT。数据里 API prompt 的用途分布如下，可见真实需求与公开 NLP 基准相距多远：</span>

```chart
{ "type": "bars", "title": "API prompt 用途分布（RM 数据集）",
  "x": { "label": "用途类别" },
  "y": { "label": "占比 (%)", "domain": [0, 50] },
  "series": [
    { "name": "占比", "points": [["生成",45.6],["开放问答",12.4],["头脑风暴",11.2],["聊天",8.4],["改写",6.6],["摘要",4.2],["分类",3.5],["其他",3.5],["封闭问答",2.6],["抽取",1.9]], "color": "kokikuchinashi", "labels": true }
  ],
  "legend": false,
  "caption": "数据来源：论文 Table 1（标注员对 API prompt 的分类）。生成类任务合计约 57%，分类+问答仅约 18%——这正是 FLAN/T0 式指令微调打不过 RLHF 的数据结构原因。" }
```

## 5. 相比其他工作的增量

<em>方法层面。</em>其一，把 RLHF 从单一任务（摘要）推广到任意自然语言指令，并给出配套的数据配方（真实 API prompt 为主、按用户切分数据集）。其二，RM 训练的 batch 化技巧：一个 prompt 的 ${K\choose 2}$ 个比较对合并为一个 batch 元素，既避免过拟合又只需 $K$ 次前向而非 ${K\choose 2}$ 次<span data-fact="paper">。其三，PPO-ptx：预训练梯度混合，把对齐税压到最小且不牺牲人类偏好。其四，系统性实验了 RM 规模：只用 6B RM，因 175B RM 不稳定且计算昂贵<span data-fact="paper">。</span></em>

<em>实验层面。</em>论文的强 claim 与审稿人核对：

| 论文声称 | 数据支持 | 核对 |
|---|---|---|
| 1.3B InstructGPT 优于 175B GPT-3 | 175B PPO-ptx 对 175B GPT-3 胜率 85±3%，对 few-shot GPT-3 胜率 71±4%<span data-fact="paper"> | 成立，且架构相同、只差人类数据微调，控制变量干净；但评估者是同一批标注员生态 |
| 真实性提升 | TruthfulQA 上 truthful+informative 频率约为 GPT-3 的两倍；封闭域幻觉率 21% vs 41%<span data-fact="paper"> | 成立；但 1.3B PPO-ptx 在 TruthfulQA 上反而略差于同尺寸 GPT-3，说明小模型上效应不稳 |
| 毒性下降 | 有 respectful 提示时毒性输出少约 25%；但去掉提示优势消失，且被明确要求输出毒性内容时 InstructGPT 比 GPT-3 更毒<span data-fact="paper"> | 声称属实但高度条件化，论文自己如实披露了反例 |
| 优于 FLAN/T0 | 头对头胜率 78±4%（FLAN）、79±4%（T0）；Likert 上 FLAN/T0 仅与 few-shot GPT-3 打平、低于 SFT 基线<span data-fact="paper"> | 成立；但 FLAN/T0 是论文自己用 1M 样本微调 GPT-3 的复刻版本，并非原版模型，且按 RM 分数选 checkpoint，偏向自家分布 |

```chart
{ "type": "bars", "title": "175B InstructGPT（PPO-ptx）对各基线的胜率",
  "x": { "label": "对手基线" },
  "y": { "label": "人类偏好胜率 (%)", "domain": [0, 100] },
  "series": [
    { "name": "胜率", "points": [["GPT-3",85],["GPT-3 few-shot",71],["FLAN",78],["T0",79]], "color": "kokikuchinashi", "labels": true },
    { "name": "随机水平", "points": [["GPT-3",50],["GPT-3 few-shot",50],["FLAN",50],["T0",50]], "color": "tokiwa" }
  ],
  "caption": "数据来源：论文摘要、4.1 与 4.2 节正文数字（API prompt 分布上的人类评估，误差棒 95% CI 约 ±3~4%）。绿色柱是 50% 的随机水平，供对照。" }
```

对齐成本这张图同样重要——它回答「值不值」：

```chart
{ "type": "bars", "title": "训练计算量对比（petaflop/s-days，对数刻度无法在此呈现，直接给数值）",
  "x": { "label": "训练阶段" },
  "y": { "label": "petaflop/s-days", "domain": [0, 3700] },
  "series": [
    { "name": "计算量", "points": [["GPT-3 预训练",3640],["SFT 175B",4.9],["PPO-ptx 175B",60]], "color": "kokikuchinashi", "labels": true }
  ],
  "legend": false,
  "caption": "数据来源：论文 5.1 节。含实验性训练在内的对齐开销约为 GPT-3 预训练的 1/60（PPO-ptx 计）到 1/740（SFT 计）。" }
```

## 6. 多个改进中哪个最有效

论文没有做把三步拆开做受控消融的严格版本，但 Figure 1/3 的模型阶梯就是一组消融证据<span data-fact="paper">：GPT-3 最差，加精心构造的 few-shot 前缀（GPT-3 prompted）有显著提升，SFT 再进一步，PPO 在其上还有大幅增益，PPO 加不加 pretraining mix 对人类偏好影响不大</span><span data-fact="paper">。即<strong>有效的排序是：RM+PPO > SFT > few-shot prompting > 原始 GPT-3</strong>，其中 RLHF 阶段贡献最大——它把 1.3B 模型抬过了 175B 基线。</span>

至于「预训练混合」这个子技巧的有效性，论文在附录给了直接证据：PPO-ptx 能在 SQuADv2、DROP 上抵消性能回退（HellaSwAG 甚至反超 GPT-3），而单纯调大 KL 系数做不到<span data-fact="paper">。综合判断，<span data-fact="infer">三步中最不可省的是带 KL 惩罚的 PPO：SFT 只解决了「格式会听」，KL-PPO 才解决了「质量偏好」，而 KL 项本身是保证 PPO 可用的前提（防 RM 过优化），去掉它训练很可能崩向 reward hacking</span>。</span>

## 7. 不足与开放问题

<em>论文自述的局限</em><span data-fact="paper">：</span>（1）对齐对象是约 40 名主要在美/东南亚英语承包标注员加上 OpenAI 研究者写下的标注指南，并非「人类价值观」，论文明确说无法对齐所有人；（2）多数比较只由 1 名标注员标注；（3）模型仍会编造事实、生成有害内容，最大的问题是<strong>几乎无条件服从用户指令，哪怕指令本身有害</strong>——被要求最大化偏见时输出比 GPT-3 更毒；（4）预训练混合不能完全消除公开数据集的性能回退；（5）对错误前提的指令缺乏辨别力、过度对冲。</em>

<em>审稿人视角的额外质疑。</em>其一，评估闭环：标注员写示范、标排序、又做最终评估，裁判和教练高度重合，held-out 标注员实验（来自同一供应商池、未筛测）缓解但不消除这个问题<span data-fact="infer">。</span>其二，所有「胜率」都定义在 OpenAI 自己的 API prompt 分布上，对外部任务的泛化只有定性展示和 TruthfulQA 一类小基准；「1.3B 打 175B」不能外推为「对齐可替代规模」。其三，KL 系数 β=0.02 是手工选的，论文未给出对 RM 过优化的定量安全边界，这个代理的质量是整个范式的天花板<span data-fact="infer">。</span>其四，代码与权重未开源，全部结论依赖单一实验室的自报数字，第三方只能靠非官方复现，如 Hugging Face TRL 库里的示例实现间接验证<span data-fact="infer">。</span>

## 参考

- 论文原文：Ouyang et al., Training language models to follow instructions with human feedback, NeurIPS 2022.
- 关键基线与相关工作：Christiano et al. 2017（RLHF 起源）；Stiennon et al. 2020（摘要 RLHF）；Wei et al. 2021（FLAN）；Sanh et al. 2021（T0）；Lin et al. 2021（TruthfulQA）。
