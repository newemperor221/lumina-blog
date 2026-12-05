# Lumina Notes — AI 技术笔记博客

基于 **LuminaMD** 渲染引擎打造的轻量全栈个人技术博客，专为 **AI 协助创作与知识沉淀** 设计。**零外部第三方依赖**（Python 3 原生标准库 + SQLite WAL + 原生 ESM），单容器 Podman 镜像仅约 50MB，1 秒构建。

## 核心特性

- **现代科技风阅读体验**：完整内置 LuminaMD 引擎（亮/暗双主题、代码 Diff/行号/高亮/复制/折叠、KaTeX 数学公式、Mermaid 图表主题同步、Callout、同步选项卡 Tabs、折叠卡片、脚注弹窗、图片灯箱、ScrollSpy 目录、阅读进度条、2x Retina 长图 / PDF / HTML 一键导出）。
- **AI 笔记工作流友好**：
  - 支持文章标记 AI 协作模型徽章（Gemini / Claude / GPT / DeepSeek 等）。
  - 在线写作后台支持**一键解析粘贴的 YAML Frontmatter**、导入本地 `.md`、**拖拽/粘贴上传图片**（魔法字节校验）。
  - 内置 **`X-API-Key` / `Bearer` 自动发文 API**，让 AI Agent 写完笔记即可自动发布上线。
  - **随时改名**：站点名称、副标题、作者信息均可在后台「站点与 AI API」面板实时修改，无需改代码或重新构建。
- **搜索与订阅**：`⌘K` / `Ctrl+K` 全文即时检索、标签筛选、时间线归档页、原生 `/rss.xml` 订阅源。

## 云端 Podman 一键部署

```bash
git clone https://github.com/newemperor221/lumina-blog.git
cd lumina-blog

# 构建镜像（零 pip 依赖，极速完成）
podman build -t lumina-blog:latest .

# 启动容器（rootless Podman 建议映射非特权端口 8080 -> 8000，数据持久化到宿主机目录）
mkdir -p ./data
podman run -d --name lumina-blog \
  -p 8080:8000 \
  -v ./data:/data:Z \
  -e BLOG_ADMIN_PASSWORD="你的强密码" \
  --restart=always \
  lumina-blog:latest
```

也可直接使用 `podman compose up -d --build`（见 [compose.yaml](./compose.yaml)）。

### 环境变量说明

| 变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `BLOG_ADMIN_PASSWORD` | `admin123` | 后台登录密码（生产环境务必设置强密码，亦可在后台修改） |
| `BLOG_SITE_TITLE` | `Lumina Notes` | 站点默认标题（后续可在后台随时修改） |
| `BLOG_API_KEY` | 启动自动生成 | AI 自动发文接口密钥（可在后台查看与重置） |
| `BLOG_DATA_DIR` | `/data` | SQLite 数据库与上传图片存储目录 |
| `BLOG_PORT` | `8000` | 容器内 HTTP 监听端口 |

## AI 自动发文 API 示例

```bash
curl -X POST http://你的域名/api/posts \
  -H "Content-Type: application/json" \
  -H "X-API-Key: 你的_API_KEY" \
  -d '{
    "ai_model": "Gemini 3",
    "status": "published",
    "markdown": "---\ntitle: 今日大模型推理优化笔记\ntags: [LLM, 推理优化]\n---\n\n# 核心要点\n\n支持全部 **LuminaMD** 语法与公式 $E=mc^2$。"
  }'
```

## 本地开发运行

```bash
python server.py
# 前台：http://127.0.0.1:8000/
# 写作后台：http://127.0.0.1:8000/admin （首次默认密码 admin123）
```
