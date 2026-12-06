# 小马错题本（Wrong Notebook）

拍照或文字录入错题，由 AI 识别、解析并标注知识点；支持错题本管理、练习、统计、试卷生成与打印导出。

本仓库是个人维护版本，已移除匿名遥测与全部上报逻辑，所有数据只保存在本地实例。

## 功能

- 拍照 / 图片 / 文字录入，AI 识别题目、答案与解析
- 知识点标签、学段与学科筛选、错题本与共享成员
- 英语生词：本地 ECDICT 查词、从错题/阅读提取、拍阅读后台识别、FSRS 复习、默写纸打印
- 轻笔记：六类笔记、拍笔记自动 OCR 建笔记、Markdown + LaTeX（含化学 `\ce{}`）、搜索与打印
- 练习、重新解答、掌握概率跟踪
- 试卷生成、打印预览与 HTML/Word 导出
- 配图默认直接裁剪原图（更快、与原题一致），需要矢量图时可手动 AI 重绘
- 数据导入导出与完整备份
- 桌面版（Windows / macOS / Linux）、Docker、源码运行

## 快速开始

### 方式一：源码运行

需要 Node.js 22 及以上（推荐 24）。

```bash
npm ci --registry=https://registry.npmjs.org
cp .env.example .env
npx prisma migrate dev
npx prisma db seed
npm run seed:dictionary
npm run dev
```

访问 `http://localhost:3100`。首次启动会在日志中打印一次性初始化链接（也可在 `config/setup-token` 中查看），打开后设置管理员账号。

### 方式二：Docker

```bash
docker compose up -d
```

镜像：`ghcr.io/damonwg99-lab/wrong-notebook:latest`。数据目录与配置目录请参考 `docker-compose.yml`。

### 方式三：桌面版

从本仓库的 Releases 下载 Windows / macOS / Linux 安装包；也可以本地构建：

```bash
node scripts/package/build.mjs bundle
node scripts/package/build.mjs desktop --win --x64
```

## 配置

所有配置都可以登录后在「设置」中修改，也可以写入 `.env`：

| 变量 | 说明 |
| --- | --- |
| `DATABASE_URL` | SQLite 路径，默认 `file:./dev.db` |
| `NEXTAUTH_SECRET` | 会话密钥，部署前务必更换 |
| `NEXTAUTH_URL` | 访问地址，如 `http://localhost:3100` |
| `AI_PROVIDER` | AI 提供商，默认 `minimax` |
| `<提供商>_API_KEY` | 对应提供商的 API Key |
| `ECDICT_MODE` | 生词词典模式：`core`（默认，约 2–3 万条）或 `full`（需自备全量 NDJSON） |

使用 OpenAI 兼容的第三方服务：

```env
AI_PROVIDER="openai"
OPENAI_BASE_URL="https://<服务地址>/v1"
OPENAI_API_KEY="<你的 key>"
OPENAI_MODEL="<模型名>"
```

内置了 OpenCode Go 渠道，订阅后复制控制台的 API Key 即可：

```env
AI_PROVIDER="opencode-go"
OPENCODE_GO_API_KEY="sk-..."
OPENCODE_GO_MODEL="deepseek-v4.1-flash"
```

也可以在「设置 → AI 设置」里直接选择「OpenCode Go」并填入 Key。

## 数据与隐私

- 数据库：`prisma/dev.db`（源码运行）或数据目录中的 `dev.db`
- 配置与密钥：`config/app-config.json`
- 图片：默认以 data URL 保存在 SQLite；配置 `MEDIA_S3_*` 后才写入对象存储
- 日志：本地文件
- 本版本**不包含**匿名遥测与数据上报；只有使用 AI 功能时，题目内容才会发送给你配置的 AI 服务商
- 使用 GeoGebra 动态演示时会加载 geogebra.org 的第三方脚本（默认关闭）
- 共享题库默认读取本地 `public/banks/index.json`，也可以通过 `NEXT_PUBLIC_QUESTION_BANK_INDEX_URL` 指向自建地址
- 生词词典来自 [ECDICT](https://github.com/skywind3000/ECDICT)（MIT），默认只导入核心词表，词典数据不进入用户备份
- 全量词典：`node scripts/build-ecdict-min.mjs --full` 生成 `data/ecdict-full.ndjson.gz`，再以 `ECDICT_MODE=full` 或 `npm run seed:dictionary -- --full --file ...` 导入；安卓安装包只带核心词典

## 开发

```bash
npm run lint
npm run test:unit
npm run test:integration
npm run test:e2e
```

提交信息格式：`<type>: <中文描述>`。

## 许可证

MIT License，详见 [LICENSE](LICENSE)。本项目基于 [wttwins/wrong-notebook](https://github.com/wttwins/wrong-notebook) 开发。生词词典与 `ts-fsrs` 的第三方许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
