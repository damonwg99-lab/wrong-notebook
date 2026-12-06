# 安装与构建

本版本提供三种使用方式：源码运行、Docker、桌面安装包。

## 源码运行

需要 Node.js 22 及以上（推荐 24）。

```bash
npm ci --registry=https://registry.npmjs.org
cp .env.example .env
npx prisma migrate dev
npx prisma db seed
npm run dev
```

首次启动时日志会打印一次性初始化链接（也保存在 `config/setup-token`），打开后创建管理员。

## Docker

```bash
docker compose up -d
```

- 镜像：`ghcr.io/damonwg99-lab/wrong-notebook:latest`
- 端口：`3000`
- 数据：挂载 `/app/data`（SQLite 数据库）
- 配置：挂载 `/app/config`（`app-config.json`、初始化令牌等）
- 环境变量：`NEXTAUTH_SECRET`、`NEXTAUTH_URL`、`PRESERVE_EXISTING_DATA=true`

也可以本地构建镜像：

```bash
docker build -t wrong-notebook:local .
```

## 桌面版

构建需要 Node.js 24，并在目标平台上执行（Prisma 引擎与构建机平台绑定）。

```bash
node scripts/package/build.mjs bundle
node scripts/package/build.mjs desktop --win --x64      # Windows
node scripts/package/build.mjs desktop --mac --arm64    # macOS Apple Silicon
node scripts/package/build.mjs desktop --linux --x64    # Linux
```

产物位于 `dist/desktop/release/`。Windows/macOS 默认不签名，系统可能提示未知开发者。

桌面版数据目录：

- Windows：`%APPDATA%/WrongNotebook`
- macOS：`~/Library/Application Support/WrongNotebook`
- Linux：`~/.config/WrongNotebook`

## CI

`.github/workflows/packages.yml` 会在推送 `v*` 标签时构建 Windows / macOS / Linux 桌面安装包并上传到 Release；`.github/workflows/build-docker.yml` 构建并推送 Docker 镜像到 `ghcr.io/<你的仓库>`。
