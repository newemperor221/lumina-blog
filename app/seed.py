"""Initial curated AI tech notes seeded on first launch (only when posts table is empty)."""

SEED_POSTS = [
    {
        "slug": "llm-streaming-markdown-architecture",
        "title": "大模型流式 Markdown 渲染架构：如何实现 60fps 零闪烁输出",
        "summary": "拆解 AI 对话界面在高频 Token 推送下的常见闪烁痛点，详解块级 FNV-1a 哈希缓存、未闭合语法自愈与懒加载图表隔离实践。",
        "tags": ["AI 工程", "前端架构", "Markdown"],
        "ai_model": "Gemini 协作",
        "pinned": 1,
        "status": "published",
        "content": r"""# 大模型流式 Markdown 渲染架构 ::badge[深度笔记]{type=accent} ::badge[60fps]{type=success}

在构建 ChatGPT、Claude 或内部 AI Copilot 产品时，**流式输出（Streaming）** 往往是用户感知最直接的体验细节。然而，如果每收到一个 SSE Token 就对全文重新执行 `innerHTML = parse(text)`，页面立刻会出现严重的==图表闪烁、代码滚动条复位与主线程掉帧==[^perf]。

> [!TIP] 核心结论
> 解决流式渲染闪烁的关键只有两条：**（1）未闭合语法前置自愈**；**（2）顶层块级 DOM 缓存复用**，让已经输出完成的块在后续帧中 100% 零重建。

---

## 一、流式渲染管线全景

```mermaid title="零闪烁流式增量渲染管线"
flowchart LR
  A[SSE Token 流] --> B[rAF 帧合并缓冲]
  B --> C[未闭合语法自愈器]
  C --> D[顶层逻辑块切片]
  D --> E{FNV-1a 哈希命中?}
  E -->|命中已完成块| F["O(1) 跳过 DOM 重绘"]
  E -->|尾部活跃块变化| G[局部 Patch + 懒加载增强]
```

## 二、关键 Diff 优化对比

将全量重绘改造为块级增量 Patch 的核心改动非常清晰：

```ts title="src/core/streaming.ts" {4,8-11}
export function patchStreamBlocks(prevMeta: BlockMeta[], nextBlocks: string[]) {
  for (let i = 0; i < nextBlocks.length; i++) {
    const isTail = i === nextBlocks.length - 1;
    const key = fastHash(`${i}:${isTail ? 'S' : 'F'}:${nextBlocks[i]}`);

    // 旧方案：无论是否变化都整页重建 innerHTML // [!code --]
    // 新方案：已完成块哈希一致时 O(1) 直接跳过，零 DOM 抖动 // [!code ++]
    if (!isTail && prevMeta[i]?.key === key) {
      replayCachedMetadata(prevMeta[i]);
      continue;
    }
    patchSingleBlock(i, nextBlocks[i], key);
  }
}
```

## 三、未闭合语法容错清单

在 Token 流传输到一半时，经常会出现半截语法：

- [x] 未闭合的代码围栏（```` ```ts ````）自动补全流式标记，保持实时高亮
- [x] 未闭合的 Mermaid 图表呈现平滑骨架屏，绝不闪烁红色报错
- [x] 未闭合的粗体 `**`、高亮 `==` 与行内代码 `` ` `` 自动临时闭合
- [x] 半截链接 `[说明](https://examp` 隐藏未完 URL，避免链接剧烈抖动

::progress[100%]{label="流式容错覆盖度" type="success"}

[^perf]: 当回复包含 2 个以上 Mermaid SVG 或多段长代码时，全量重绘单帧耗时往往超过 45ms，直接跌破 24fps；改为块级缓存后每帧仅需 ~1.2ms。
""",
    },
    {
        "slug": "transformer-attention-and-kv-cache-notes",
        "title": "Transformer 注意力机制与 KV-Cache 显存计算笔记",
        "summary": "从缩放点积注意力公式出发，一步步推导自回归推理阶段 KV-Cache 的显存占用模型、GQA 分组查询优化与长上下文瓶颈。",
        "tags": ["LLM 原理", "推理优化", "数学推导"],
        "ai_model": "Claude 协作",
        "pinned": 0,
        "status": "published",
        "content": r"""# Transformer 注意力机制与 KV-Cache 显存推导 ::badge[LLM 原理]{type=info}

理解大模型推理延迟与显存瓶颈，最直接的切入点就是 **Scaled Dot-Product Attention** 以及自回归解码时的 **KV-Cache** 机制。

---

## 一、核心公式回顾

对于输入序列长度为 $n$、注意力头维度为 $d_k$ 的查询矩阵 $Q$、键矩阵 $K$ 与值矩阵 $V$，标准缩放点积注意力定义为：

$$
\text{Attention}(Q, K, V) = \text{softmax}\!\left(\frac{Q K^{\top}}{\sqrt{d_k}}\right) V
$$

之所以除以 $\sqrt{d_k}$，是因为当 $q_i, k_j \sim \mathcal{N}(0, 1)$ 独立同分布时，点积 $q \cdot k$ 的方差会放大到 $d_k$；缩放后方差重新归一化为 $1$，防止 $\text{softmax}$ 进入梯度极小的饱和区。

---

## 二、KV-Cache 显存占用公式

在 Decode 阶段，每生成一个新 Token 只需要计算当前步的 $q_t$，并复用历史所有步缓存的 $K_{1:t}$ 与 $V_{1:t}$。单请求在 BF16/FP16（2 字节）精度下的 KV-Cache 显存占用为：

$$
\text{Mem}_{\text{KV}} = 2 \times L \times H_{\text{kv}} \times d_{\text{head}} \times S \times B \times 2\text{ bytes}
$$

其中：
- $L$：Transformer 层数（例如 70B 模型常见 $L = 80$）
- $H_{\text{kv}}$：KV 注意力头数量（使用 **GQA** 时显著小于 Query 头数）
- $S$：上下文长度（Context Length），$B$：并发 Batch Size

### 不同注意力变体对比

| 架构类型 | KV 头数关系 | 显存节省比例 | 代表模型 |
| :--- | :---: | :---: | :--- |
| **MHA**（多头注意力） | $H_{\text{kv}} = H_q$ | 基准 1× | GPT-3 / LLaMA-1 |
| **GQA**（分组查询注意力） | $H_{\text{kv}} = H_q / g$ | 4× ~ 8× | LLaMA-3 / Qwen2.5 |
| **MLA**（多头潜在注意力） | 低秩压缩潜向量 $c_{\text{KV}}$ | > 10× | DeepSeek-V2 / V3 |

:::details 点击查看 Python 快速估算脚本
```python title="kv_cache_calc.py"
def estimate_kv_cache_gb(
    layers: int,
    kv_heads: int,
    head_dim: int,
    seq_len: int,
    batch_size: int = 1,
    bytes_per_elem: int = 2,
) -> float:
    total_bytes = 2 * layers * kv_heads * head_dim * seq_len * batch_size * bytes_per_elem
    return round(total_bytes / (1024 ** 3), 3)

# 示例：Llama-3 70B (80 layers, 8 KV heads, 128 dim) @ 32K context
print("KV-Cache (GB):", estimate_kv_cache_gb(80, 8, 128, 32768))
```
:::

> [!IMPORTANT] 工程直觉
> 推理吞吐的瓶颈往往不是算力（FLOPS），而是 **显存带宽（Memory Bandwidth）**——每个解码步都要把全部权重和 KV-Cache 从 HBM 搬运到片上 SRAM。这也是 PagedAttention、FP8 KV-Cache 与投机采样能大幅提速的根本原因。
""",
    },
    {
        "slug": "podman-rootless-ai-blog-deployment",
        "title": "使用 Rootless Podman 与 API Key 打造全自动 AI 笔记工作流",
        "summary": "记录如何用无 Root 权限的 Podman 部署单容器博客，并通过 REST API Key 让任意 AI Agent 写完笔记后自动发布上线。",
        "tags": ["Podman", "运维部署", "自动化"],
        "ai_model": "AI 协作",
        "pinned": 0,
        "status": "published",
        "content": r"""# Rootless Podman 与 AI 自动发文工作流 ::badge[实战指南]{type=success}

本博客本身就是一个 **单容器、零外部依赖** 的轻量全栈应用，所有文章与上传图片都持久化在挂载的 `/data` 目录中，非常适合在云端用 **Rootless Podman** 长期稳定运行。

---

## 一、Podman 一键部署命令

::::tabs{group="deploy"}
@tab Podman CLI
```bash title="deploy.sh"
podman build -t lumina-blog:latest .

podman run -d --name lumina-blog \
  -p 8080:8000 \
  -v lumina-blog-data:/data:Z \
  -e BLOG_ADMIN_PASSWORD="your-strong-password" \
  --restart=always \
  lumina-blog:latest
```
@tab Podman Compose
```yaml title="compose.yaml"
services:
  blog:
    build: .
    container_name: lumina-blog
    restart: always
    ports:
      - "8080:8000"
    environment:
      BLOG_ADMIN_PASSWORD: "change-me-in-prod"
      BLOG_SITE_TITLE: "Lumina Notes"
    volumes:
      - ./data:/data:Z
```
::::

> [!WARNING] SELinux 挂载提示
> 在 CentOS / Rocky / Fedora 等开启 SELinux 的服务器上，挂载宿主机目录到 Podman 容器时务必加上 `:Z` 后缀（例如 `-v ./data:/data:Z`），否则容器内写入 SQLite 可能会遇到 `Permission denied`。

---

## 二、让 AI Agent 直接调用 API 自动发笔记

登录右上角 **写作后台 → 站点设置** 即可复制你的专属 `API Key`。之后无论是本地脚本、工作流还是你的 AI 助手，只需一条 `POST /api/posts` 请求（支持直接传带 YAML Frontmatter 的原始 Markdown！）就能自动发布文章：

```bash title="publish-note.sh"
curl -X POST https://your-blog.com/api/posts \
  -H "Content-Type: application/json" \
  -H "X-API-Key: 你的_API_KEY" \
  -d '{
    "ai_model": "Gemini 3",
    "status": "published",
    "markdown": "---\ntitle: 今日 RAG 检索优化实验记录\ntags: [RAG, 向量检索]\n---\n\n# 实验背景\n\n使用混合检索（BM25 + Dense）后召回率提升 **18.4%**..."
  }'
```

按下 [[⌘]] + [[K]] 随时体验全局文章搜索，或点击页面顶部「写文章」进入分栏实时编辑工作台！
""",
    },
]
