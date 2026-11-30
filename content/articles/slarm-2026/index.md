---
title: "SLARM：给前馈 4D 重建加上高阶运动、语言对齐语义和流式推理"
slug: slarm-2026
parent: feedforward-3dgs
link: https://arxiv.org/abs/2603.22893
venue: CVPR 2026 Highlight
date: 2026-11-30
authors: Zhicheng Qiu, Jiarui Meng, Tong-an Luo, Yican Huang, Xuan Feng, Xuanfu Li, Zhan Xu（华为技术有限公司 Huawei Technologies）
tags: [4DGS, 动态场景重建, 场景流, 语言对齐, 流式推理, 3DGS]
summary: "STORM 把前馈重建从静态推到了动态，但它假设场景里所有东西做匀速运动，也不懂语义、不能流式推理。SLARM 用三阶 Taylor 展开表示每个高斯的位移，只用可微渲染监督就学会了场景流，EPE 从 0.304 降到 0.240；再把 LSeg 的语言对齐特征蒸馏进每个高斯，WOD 上的分割 mIoU 从 0.55 提到 0.67；最后用窗口因果注意力做到显存不随帧数增长。"
---

## 论文信息

- **论文地址**：<https://arxiv.org/abs/2603.22893>（CVPR 2026 Highlight，据官方仓库自述）
- **代码地址**：[GitHub · kevinchiu19/SLARM](https://github.com/kevinchiu19/SLARM)（官方仓库，MIT 协议，含训练、离线与流式推理、文本查询脚本，同时提供 NVIDIA GPU 与华为昇腾 NPU 两套安装说明）
- **项目主页**：[kevinchiu19.github.io/SLARM](https://kevinchiu19.github.io/SLARM/)（有新视角视频结果）
- **作者与机构**：Zhicheng Qiu、Jiarui Meng、Tong-an Luo（共同一作）、Yican Huang、Xuan Feng、Xuanfu Li（通讯）、Zhan Xu，全部来自华为技术有限公司（Huawei Technologies Ltd.），论文给出的作者邮箱都是 huawei.com 域名。<span data-fact="prior">华为是国内的信息通信设备公司，近年在自动驾驶与空间智能方向持续投入自研模型，本文的训练也是在它自家的昇腾 910B 上完成的。</span><span data-fact="infer">从全员企业邮箱、以自动驾驶数据集为主实验来看，这是一篇面向车载感知落地的研究，流式推理和 NPU 支持都是为了这个目标。</span>

> **审稿人速览**：把 STORM 的匀速运动换成三阶 Taylor 展开，再蒸馏一份语言对齐语义，前馈动态重建的 EPE 从 0.304 降到 0.240、PSNR 从 25.86 升到 27.49 dB，数字扎实，消融也比多数同类工作完整。最大的疑点是这些头条数字都来自离线全注意力的 SLARM-F，而论文主打的流式版本 SLARM-W 的 EPE 是 0.337，比 STORM 还差；分割上 11.6 个点的 mIoU 提升也有相当一部分来自在 WOD 标注上微调，对手是只在 Cityscapes 上预训练的 2D 模型。

## 1. Research Problem

先说问题为什么难。静态场景的前馈重建在 VGGT 之后已经相当成熟：给若干张带位姿的图，一个 Transformer 一次前向吐出整场景的点图和相机参数。动态场景把这个前提打破了：不同时刻的帧不再描述同一个几何体，把 20 帧图的 token 直接放在一起做注意力，运动物体在不同帧里的像素会互相污染，重建出来是一团被平均掉的鬼影。要正确处理，模型必须知道每个三维点随时间怎么动，这就是场景流；而场景流的真值在真实数据里几乎不存在，Waymo 这种靠激光雷达和人工标注拿到三维流的数据集屈指可数。

背景方面，<span data-fact="prior">逐场景优化的动态重建方法（时空 NeRF、4DGS 一类）需要几分钟到几小时的优化，难以泛化。</span><span data-fact="prior">STORM 是第一个把动态场景做成前馈模型的工作之一：它沿用 DUST3R 系的两帧输入范式，给每个 token 预测三维速度，渲染中间时刻时把高斯沿速度线性外推。</span>SLARM 这篇论文的出发点就是 STORM 的三个短板，论文把它们列得很清楚：

1. **运动模型太简单。** STORM 假设匀速运动，但真实场景里行人迈步、车辆起步都不是匀速的。
2. **没有语义。** 只输出几何与外观，下游的感知与推理任务用不上。
3. **推理不流式。** 需要把多帧打包成一个 batch 做前向，不能来一帧处理一帧，延迟和显存随序列长度增长。

解决这三点的价值很直接：自动驾驶和具身智能需要的正是一个能在线运行、既知道东西在哪、怎么动、又知道它是什么的 4D 表征。论文摘要给的三个数字是：运动精度提升 21%，重建 PSNR 提升 1.6 dB，分割 mIoU 提升 20%。

## 2. Prior Work

论文把相关工作分成三块，我按机制层面补上局限。

**前馈动态重建。** <span data-fact="paper">4DGT 从单目视频学 4D 高斯 Transformer 但需要稠密三维监督；MoVieS 做快速动态新视角合成，但依赖预先算好的 4D 点轨迹或多视角立体；Pi3 用置换等变的几何学习处理动态，但只给逐帧重建，帧与帧之间没有对应关系，做不了运动推理。</span>STORM 是最接近的前作，它的核心是把高斯的位置变化表示成恒定速度，论文 Figure 5(a) 用一个行人场景说明后果：STORM 重建出来的行人各帧几乎是同一个姿势，步态不见了。

**语义三维理解。** <span data-fact="prior">LERF 开创了把 2D CLIP 特征蒸馏进 3D 辐射场的做法，之后的语义 3DGS 工作大多仍需逐场景优化。</span><span data-fact="paper">Uni3R 把静态前馈重建和语言对齐语义统一起来，但没有时间维度。</span>SLARM 要做的是把这条线延伸到 4D：每个高斯除了几何与颜色，还带一个能和文本 embedding 做内积的语义向量，并且这个向量跟着高斯一起运动。

**流式三维感知。** <span data-fact="paper">StreamVGGT、Stream3R 这类因果化的流式重建只处理逐帧几何，不建模连续形变。</span>离线动态方法在渲染中间时刻时可以同时用过去和未来的帧插值；流式设定下严格因果，只有当前与过去的观测，这对运动处理提出了不同的要求，第 4 节会讲论文怎么绕过去。

## 3. Core Intuition

核心想法可以拆成两句很朴素的话。

第一句：**预测一个点未来在哪，不要直接预测位置，预测它在当前时刻的导数。** 位置是时间的高阶函数，直接回归「1 秒后在哪」要求网络在训练时见过各种时间间隔；而速度、加速度、加加速度是物体的局部性质，在短时间窗内几乎不变，用 Taylor 展开一组合成就能得到任意时刻的位移，而且完全由渲染误差反传学出来，不需要任何流真值。STORM 已经走了半步，只保留一阶；SLARM 走到三阶。

<div data-viz="motionOrder"></div>

第二句：**让每个高斯带一段语义向量，语义就会反过来约束运动。** 一辆车的所有高斯语义向量相似，运动也应该一致；把 LSeg 的语言对齐特征渲染出来和 2D 特征做 MSE，等于免费得到了一个跨帧一致的正则项。论文的消融显示加了语义损失后 EPE 从 0.279 降到 0.276，再加分类损失降到 0.240，PSNR 与分割指标同步上升。

## 4. Method

### 4.1 整体 Pipeline

```chart
{
  "type": "flow",
  "title": "SLARM Pipeline（按论文 Figure 2 重绘）",
  "nodes": [
    { "id": "in", "label": "视频帧 + 位姿", "sub": "多帧图像 K, P", "col": 0 },
    { "id": "enc", "label": "ViT + 光线坐标", "sub": "patch 8×8，Plücker", "col": 1 },
    { "id": "att", "label": "交替注意力 ×12", "sub": "帧内注意力 + 全局注意力", "col": 2 },
    { "id": "head", "label": "三个解码头", "sub": "高斯 / 运动 / 语义", "color": "kokikuchinashi", "col": 3 },
    { "id": "out", "label": "逐像素 4D 高斯", "sub": "几何 + 运动系数 + 语义", "color": "kokikuchinashi", "col": 4 }
  ],
  "edges": [["in", "enc"], ["enc", "att"], ["att", "head"], ["head", "out"]],
  "caption": "按论文 Figure 2 重绘。橙色是本文相对 STORM 新增的部分：运动头输出三阶 Taylor 系数，语义头输出语言对齐特征。"
}
```

看第三个节点到第四个节点：骨干网络和 STORM 基本一致（12 层、768 维、帧内与全局交替注意力），论文的贡献集中在解码头输出什么。

### 4.2 高阶运动表示

对每个像素对应的高斯，运动头输出 $L$ 组系数，每组是一个标量速率 $s_l$ 和一个三维方向向量 $\bm{v}_l$，归一化后相乘得到运动系数：

$$
\bm{m}_l = s_l \cdot \frac{\bm{v}_l}{\|\bm{v}_l\|_2}
$$

$l$ 是阶数下标，取 $0,\dots,L-1$；$s_l$ 是第 $l$ 阶导数的大小（速度、加速度、加加速度）；$\bm{v}_l$ 是对应的方向；$\|\cdot\|_2$ 是 L2 范数，除以它把方向归一化成单位向量。直觉上，这是把「一个向量的模长和方向拆成两个输出」，让网络不用同时学两件事。

给定时间偏移 $\Delta t$，位移是各阶贡献的 Taylor 型求和：

$$
\bm{\Gamma}(\Delta t) = \sum_{l=0}^{L-1} \frac{\bm{m}_l \cdot (\Delta t)^{l+1}}{(l+1)!}
$$

$\bm{\Gamma}$ 是位移向量，$(l+1)!$ 是阶乘，这正是 $n$ 阶导数积分 $n+1$ 次后的系数。论文取 $L=3$，对应速度、加速度、加加速度三项。代一个数：一辆车 $s_0=1$、$s_1=-2.4$、$s_2=3.6$（归一化单位），方向都沿 $x$ 轴，那么 $\Delta t=0.8$ 时位移是 $0.8 - 2.4\times0.64/2 + 3.6\times0.512/6 = 0.339$；只取一阶会算成 $0.8$，偏了一倍多。

**只用渲染监督学运动。** 设时刻 $t$ 的高斯集合是 $\mathcal{G}_t=\{(\bm{\mu}_i,\alpha_i,\bm{q}_i,\bm{s}_i,\bm{c}_i)\}$，$\bm{\mu}$ 是位置，$\alpha$ 是不透明度，$\bm{q}$ 是旋转四元数，$\bm{s}$ 是尺度，$\bm{c}$ 是颜色。把位置加上位移、其他属性保持不变，得到 $t+\Delta t$ 时刻的高斯：

$$
\mathcal{G}_{t\to t+\Delta t} = \{(\bm{\mu}_i + \bm{\Gamma}_i(\Delta t),\ \alpha_i,\ \bm{q}_i,\ \bm{s}_i,\ \bm{c}_i)\}_{i=1}^{N}
$$

$N$ 是高斯数，下标 $i$ 是第 $i$ 个高斯。然后用可微光栅化把 $\mathcal{G}_{t\to t+\Delta t}$ 渲染到 $t+\Delta t$ 时刻的相机，得到 $\hat{\mathbf{I}}_{t+\Delta t}$，和真实帧 $\mathbf{I}_{t+\Delta t}$ 做 MSE 加 LPIPS：

$$
\mathcal{L}_{\mathrm{rgb}} = \|\hat{\mathbf{I}}_{t+\Delta t} - \mathbf{I}_{t+\Delta t}\|_2^2 + \lambda_{\mathrm{lpips}}\cdot\mathrm{LPIPS}(\hat{\mathbf{I}}_{t+\Delta t},\ \mathbf{I}_{t+\Delta t})
$$

$\|\cdot\|_2^2$ 是逐像素平方误差，$\lambda_{\mathrm{lpips}}=0.05$ 是感知损失权重。整条链路没有一处在和流真值比较：运动学得对不对，只看它能不能把 $t$ 时刻的高斯搬到正确的位置，使渲染出来的图和 $t+\Delta t$ 的真实照片对上。

![Figure 2：SLARM 的 Pipeline。共享权重的 ViT 提取图像 token，拼接天空 token 与仿射 token 后做帧内注意力和全局注意力，再送入三个解码头（来自论文原文）](./images/pipeline.jpg)

### 4.3 语言对齐语义

每个高斯额外带一个语义向量 $\bm{f}^{\mathrm{sem}}_j\in\mathbb{R}^{d}$，$d$ 是特征维度，实现里先用 64 维，再用一个轻量 MLP 解码到 512 维以对齐 LSeg。渲染时和颜色一样做 alpha 混合，得到语义特征图 $\hat{\mathbf{F}}_{t+\Delta t}\in\mathbb{R}^{h\times w\times d}$；监督信号是冻结的 LSeg 在真实帧上提出的特征 $\tilde{\mathbf{F}}_{t+\Delta t}$，两者做 MSE：

$$
\mathcal{L}_{\mathrm{sem}} = \|\tilde{\mathbf{F}}_{t+\Delta t} - \hat{\mathbf{F}}'_{t+\Delta t}\|_2^2
$$

$\hat{\mathbf{F}}'$ 是经 MLP 解码后的语义图，$h,w$ 是特征图的高宽。因为高斯是带着语义一起运动的，这个损失还隐含了一个跨帧约束：同一个物体在不同帧里的特征必须一致。

对有人工标注的数据，论文再加一个分类损失：把每个位置的特征 $\bm{f}_{ij}$ 和 $K$ 个类别的 CLIP 文本 embedding $\bm{t}_k$ 做内积，除以温度 $\tau=0.07$ 后做 softmax，对真实类别 $k_{ij}$ 取交叉熵：

$$
\mathcal{L}_{\mathrm{cls}} = \frac{1}{hw}\sum_{i,j=1}^{h,w} -\log\frac{\exp(\bm{f}_{ij}\cdot\bm{t}_{k_{ij}}/\tau)}{\sum_{k=1}^{K}\exp(\bm{f}_{ij}\cdot\bm{t}_k/\tau)}
$$

$i,j$ 是像素坐标，$K$ 是类别数，$\tau$ 是温度。推理时用同一套内积，把文本换任意短语就能做开放词表的查询，论文说这些特征可以直接喂给 LLM 做场景级推理。

![Figure 3：语义监督的两种方式。左侧是无标注数据上蒸馏 LSeg 特征，右侧是在有标注数据上与类别文本 embedding 对齐（来自论文原文）](./images/semantic.jpg)

### 4.4 流式推理

流式设定下只有当前帧 $\mathbf{I}_t$ 和过去的帧 $\mathbf{I}_{t-\Delta t},\mathbf{I}_{t-2\Delta t},\dots$ 可用，时间步长 $\Delta t$ 通常取 5 帧。模型输出当前几何 $\mathcal{G}_t$ 和对应的运动函数 $\bm{\Gamma}_t$：

$$
(\mathcal{G}_t, \bm{\Gamma}_t) = \phi(\mathbf{I}_t \mid \mathbf{I}_{t-\Delta t}, \mathbf{I}_{t-2\Delta t}, \dots)
$$

$\phi$ 是因果的流式重建器。关键在 Figure 4 的两种模式：离线模式用所有输入帧插值出目标帧；在线模式只能把当前帧 $t$ 的高斯**向后**搬到 $t-\Delta t$，也就是用未来的观测去修补过去的画面。于是 $[t-\Delta t, t]$ 区间的场景由三部分拼成：$t-\Delta t$ 的静态高斯、$t$ 的静态高斯、以及 $t$ 时刻动态高斯向后搬回去的那一份。

静态和动态按位移大小分：

$$
\mathcal{G}^{\mathrm{static}} = \{g \mid \|\bm{\Gamma}_g(\Delta t)\| \le \tau_m\},\quad \mathcal{G}^{\mathrm{dynamic}} = \{g \mid \|\bm{\Gamma}_g(\Delta t)\| > \tau_m\}
$$

$g$ 是一个高斯，$\tau_m$ 是运动阈值。静态部分两帧都保留以保证几何一致，动态部分只保留最新一帧的外推，这样不会在新时刻出现空洞。阈值 $\tau_m$ 的取值论文没有给出。

### 4.5 训练

总损失是五项相加：$\mathcal{L}_{\mathrm{total}} = \mathcal{L}_{\mathrm{rgb}} + \mathcal{L}_{\mathrm{depth}} + \lambda_{\mathrm{sky}}\mathcal{L}_{\mathrm{sky}} + \lambda_{\mathrm{reg}}\mathcal{L}_{\mathrm{reg}} + \lambda_{\mathrm{feat}}\mathcal{L}_{\mathrm{feat}}$。

- $\mathcal{L}_{\mathrm{depth}}$ 是渲染深度和**真值深度**（激光雷达）的 L1 误差，只在有效像素上算。
- $\mathcal{L}_{\mathrm{sky}}$ 让天空像素的 alpha 趋近 0，天空掩码由 DepthAnythingV2 取深度为 0 的像素得到。
- $\mathcal{L}_{\mathrm{reg}} = \sum_l \|\bm{m}_l\|_2^2$ 压高阶系数，先验是大部分场景是静态的。
- $\mathcal{L}_{\mathrm{feat}}$ 先用 $\mathcal{L}_{\mathrm{sem}}$ 训 200k 步，再换 $\mathcal{L}_{\mathrm{cls}}$ 训 3k 步。

权重：$\lambda_{\mathrm{sky}}=0.1$，$\lambda_{\mathrm{reg}}=0.005$，$\lambda_{\mathrm{feat}}=1.0$。数据是 Waymo Open Dataset（WOD）的 798 条训练序列、202 条验证序列，每条约 20 秒、10 fps；输入下采样 8 倍到 160×240，提取 LSeg 特征时用 320×480。硬件是 64 张昇腾 910B，batch 64，训 4 天。

一个值得记的工程细节：高斯尺度初始化偏大（$\min(\exp(x-0.693), 0.5)$），论文说这样自监督运动学习更稳定；不透明度初始化偏稀疏（$\mathrm{sigmoid}(x-2)$），沿用 GS-LRM。

## 5. 相比其他工作的增量

**方法层面。** 相对 STORM 新增三件事：运动表示从一阶速度变成三阶 Taylor 系数；每个高斯多了语言对齐语义向量及两阶段蒸馏；注意力改成窗口因果注意力，支持逐帧流式推理和向后传播的动态处理。相对 Uni3R 这类静态语义前馈方法，新增了时间维度和运动场。

**实验层面。** 在 WOD 上同时评了重建（PSNR、SSIM、深度 RMSE）、场景流（EPE3D、Acc$_5$、Acc$_{10}$、角度误差）和分割（mIoU、Acc）三个任务，并在 NuScenes 和 Argoverse2 上做了跨数据集验证，还给了运动阶数、语义损失项、在线/离线速度与显存三组消融。对一篇前馈重建论文来说，这个实验覆盖面是偏完整的。

**审稿人核对三个头条数字：**

- **「运动精度提升 21%」**：$(0.304-0.240)/0.304 = 21.0\%$，算术成立，但只对离线版 SLARM-F 成立。<span data-fact="infer">流式版 SLARM-W 的 EPE 是 0.337，比 STORM 的 0.304 差 11%，角度误差 0.725 也比 STORM 的 0.667 差。论文正文写「所有指标优于所有方法」是过度概括。</span>
- **「PSNR 提升 1.6 dB」**：27.49 − 25.86 = 1.63 dB，成立；流式版是 27.30，提升 1.44 dB。动态区域上的差距更大，SSIM 从 0.623 到 0.691。
- **「分割 mIoU 提升 20%」**：最强 2D 基线 Mask2Former-Swin 是 0.5505，SLARM 0.6663，相对提升 21%，绝对是 11.6 个点。<span data-fact="infer">但所有 2D 基线只在 Cityscapes 上预训练，SLARM 在 WOD 的语义标注上用 $\mathcal{L}_{\mathrm{cls}}$ 微调过，这是在别人没见过的测试域上比的。更公平的参照是消融图里只用 $\mathcal{L}_{\mathrm{sem}}$ 的版本，mIoU 0.56，和 Mask2Former-Swin 基本持平。</span>

## 6. 多个改进中哪个最有效

论文的消融分三组，我把数字重画成图。

**运动阶数（Figure 5(c)）。** 从 1 阶到 2 阶 PSNR 从 26.68 升到 27.45，EPE 从 0.264 降到 0.243；2 阶到 3 阶只再涨 0.04 dB，EPE 再降 0.003；4 阶几乎没有变化。论文据此选 $L=3$。

```chart
{
  "type": "bars",
  "title": "运动阶数消融：全图 PSNR（WOD 验证集，Figure 5(c)）",
  "x": { "label": "SLARM 的运动阶数（STORM 为对照）" },
  "y": { "label": "PSNR（dB）", "domain": [25, 28] },
  "series": [
    {
      "name": "STORM（Table 1）",
      "color": "tokiwa",
      "points": [["STORM", 25.86]]
    },
    {
      "name": "SLARM（Figure 5(c)）",
      "color": "kokikuchinashi",
      "points": [["1 阶\n（匀速）", 26.68], ["2 阶", 27.45], ["3 阶", 27.49], ["4 阶", 27.5]]
    }
  ],
  "caption": "数据来自论文 Figure 5(c)（PSNR 柱）与 Table 1。同一张消融图里 EPE 为 0.264 / 0.243 / 0.240 / 0.240。"
}
```

这张图有一个论文没有明说的读法。<span data-fact="infer">1 阶就是 STORM 的匀速假设，但它在 SLARM 框架里已经拿到 26.68 dB 和 0.264 的 EPE，比 STORM 本身（25.86 / 0.304）好得多。也就是说，相对 STORM 的 1.63 dB 总增益里，高阶运动只解释 0.81 dB，EPE 的 0.064 总降幅里只解释 0.024；剩下的一半以上来自语义蒸馏、架构和训练配置等其他因素。</span>所以「高阶运动建模是本文最有效的改进」这句话并不准确，它大约占一半。

**语义损失（Figure 5(b)）。** 基线 27.37 / 0.279；加 $\mathcal{L}_{\mathrm{sem}}$ 后 27.43 / 0.276；再加 $\mathcal{L}_{\mathrm{cls}}$ 后 27.49 / 0.240。语义对几何的直接帮助很小，PSNR 只动 0.06 dB；分割指标从无到有，mIoU 0.56、Acc 0.81，加分类损失后到 0.66、0.89。

**在线 vs 离线（Figure 5(d)）。** 输入 36 帧时，全注意力的 SLARM-F 耗时 4248 ms、显存 63 GB；窗口注意力的 SLARM-W 耗时 1652 ms、显存稳定在 23 GB。

```chart
{
  "type": "line",
  "title": "推理耗时随输入帧数的变化（Figure 5(d)）",
  "x": { "label": "输入帧数", "ticks": [24, 28, 32, 36] },
  "y": { "label": "推理耗时（ms）", "domain": [0, 4600] },
  "series": [
    { "name": "SLARM-F 全注意力（离线）", "color": "tokiwa", "points": [[24, 1121], [28, 2362], [32, 2863], [36, 4248]], "labels": true },
    { "name": "SLARM-W 窗口注意力（在线）", "color": "kokikuchinashi", "points": [[24, 1053], [28, 1317], [32, 1453], [36, 1652]], "labels": true }
  ],
  "caption": "数据来自论文 Figure 5(d)。同一张图里显存为 F：27 / 36 / 49 / 63 GB，W 恒为 23 GB。"
}
```

看两条线的斜率：窗口版的耗时近似线性且斜率小，全注意力版明显超线性，36 帧时已经是窗口版的 2.6 倍。<span data-fact="infer">按总量除以帧数，窗口版每帧约 44 到 46 ms，低于 WOD 10 fps 视频每帧 100 ms 的预算，论文说的实时是成立的；但论文没有单独报告逐帧延迟，这个数字是我算的。</span>

![Figure 5：(a) 行人场景定性对比；(b) 语义损失项的影响；(c) 运动阶数的影响；(d) 在线与离线模式的速度与显存对比（来自论文原文）](./images/ablation.jpg)

## 7. 不足与开放问题

**论文自述的局限。** 需要精确的相机位姿；依赖光度一致性，玻璃、镜面这类复杂材质处理不好；未来方向是自标定和更真实的场景表示。

**审稿人视角的额外质疑。**

1. **流式版本的运动精度反而不如 STORM。** SLARM-W 的 EPE 0.337、角度误差 0.725，都落后于 STORM 的 0.304 和 0.667，Acc 略高。论文把它归因于在线模式只能向后传播动态高斯，但没有量化向后传播本身损失了多少。<span data-fact="infer">这意味着论文最想强调的两个卖点，高阶运动和流式推理，目前是不能同时拿到的：要流式就让出约 0.1 m 的 EPE。</span>

2. **流式消融缺失。** 窗口大小、历史帧数、$\tau_m$ 的取值、时间步长 $\Delta t=5$ 的选择，全都没有消融。Eq. 8 之后对静态和动态分区的描述也依赖 $\tau_m$，而它的值论文没给。

3. **语义增益的归因不干净。** 从 $\mathcal{L}_{\mathrm{sem}}$ 换到 $\mathcal{L}_{\mathrm{cls}}$ 只多训了 3k 步，EPE 却从 0.276 掉到 0.240（降 13%），比运动阶数从 2 到 3 的变化大一个数量级。<span data-fact="guess">一个只作用于语义头的分类损失能在 1.5% 的训练步数里把场景流提 13%，我更倾向于认为是额外 3k 步带来的整体收敛，而不是语义对几何的「紧耦合」，但论文没有给对照组。</span>

4. **「自监督」只对运动成立。** 深度用的是激光雷达真值的 L1 监督，位姿是给定的，语义蒸馏依赖冻结的 LSeg 和 CLIP 文本编码器。真正没有监督的只有运动系数。

5. **分割比较的公平性。** 2D 基线只在 Cityscapes 上预训练，而 SLARM 在 WOD 标注上微调过，还在同一分辨率的 160×240 下比较。<span data-fact="infer">在 WOD 训练集上微调一下 Mask2Former，差距很可能会明显缩小。</span>另外 Table 2 只写了一个「SLARM」，没说它是 F 还是 W。

6. **分辨率与数据规模。** 输入是 160×240，比 STORM 一类方法的常用设置更低，PSNR 数字不能跨论文直接比较；训练只有 798 条 WOD 序列，跨数据集（Table 4）在 Argoverse2 上相对 STORM 只高 0.36 dB。

7. **小的不一致。** $\mathcal{L}_{\mathrm{reg}}$ 的求和写到 $l=3$，但 $L=3$ 时阶数下标只到 2；附录说运动头对 $l\in\{1,2,3\}$ 各输出一组系数，正文却是 $l\in\{0,\dots,L-1\}$；正文把重建结果写成 Table 2，实际是 Table 1。都是笔误级别，但读者复现时会卡一下。

![Figure 6：语义分割定性对比（来自论文原文）](./images/segmentation.jpg)

总的来说，SLARM 是一篇工程完成度很高的工作：它把运动、语义、流式三件事塞进一个前向，每个模块都有明确的动机和可核对的数字，训练与推理代码、NPU 支持也都放出来了。它的问题在叙事而不是方法：头条数字用离线版，流式版的运动精度退步没有正面讨论，语义的「紧耦合」增益也缺一个干净的对照。<span data-fact="infer">如果后续能补上窗口大小和 $\tau_m$ 的消融，再在同等训练数据下和 2D 分割模型比一次，这篇的结论会稳得多。</span>

## 参考

- 论文原文：[arXiv 2603.22893](https://arxiv.org/abs/2603.22893)
- 官方代码与项目主页：见文首「论文信息」
- 关键前作：STORM（前馈动态重建，匀速假设）、VGGT（交替注意力骨干）、LSeg（语言驱动语义分割的蒸馏教师）、Uni3R（静态前馈语义重建）
