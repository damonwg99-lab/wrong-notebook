#!/usr/bin/env node
/**
 * 安装包构建脚本
 *
 *   node scripts/package/build.mjs bundle [--skip-build]   构建通用服务端包 dist/bundle
 *   node scripts/package/build.mjs desktop [electron-builder 参数...]
 *                                                          打包 Windows / macOS / Linux 桌面安装包
 *
 * 版本号依次取 --version、环境变量 PACKAGE_VERSION、package.json。
 * Prisma 引擎与当前构建机平台一致，因此桌面端与原生服务端安装包需在目标平台上构建（见 .github/workflows/packages.yml）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prunePrismaRuntime } from './prune-prisma.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist');
const BUNDLE = path.join(DIST, 'bundle');
const WORK = path.join(DIST, '.work');
const PACKAGING = path.join(ROOT, 'packaging');
const rootPkg = readJson(path.join(ROOT, 'package.json'));

const [command, ...rest] = process.argv.slice(2);
const flags = parseFlags(rest);
const version = String(flags.version || process.env.PACKAGE_VERSION || rootPkg.version).replace(/^v/, '');

function parseFlags(args) {
    const out = { _: [] };
    for (let i = 0; i < args.length; i++) {
        const m = /^--(version)(?:=(.*))?$/.exec(args[i]);
        if (m) out[m[1]] = m[2] ?? args[++i];
        else if (args[i] === '--skip-build') out.skipBuild = true;
        else out._.push(args[i]);
    }
    return out;
}

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
    fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

function log(message) {
    console.log(`\n[package] ${message}`);
}

function run(cmd, args, options = {}) {
    const result = spawnSync(cmd, args, {
        cwd: ROOT,
        stdio: 'inherit',
        shell: process.platform === 'win32' && !path.isAbsolute(cmd),
        ...options,
        env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', ...options.env },
    });
    if (result.status !== 0) {
        throw new Error(`命令失败（退出码 ${result.status}）：${cmd} ${args.join(' ')}`);
    }
}

/** 用当前 Node 运行仓库内依赖的 CLI，避免 Windows 下 npx 的引号问题 */
function runNodeBin(relPath, args, options) {
    run(process.execPath, [path.join(ROOT, 'node_modules', relPath), ...args], options);
}

function copy(src, dest) {
    fs.cpSync(src, dest, {
        recursive: true,
        force: true,
        verbatimSymlinks: true,
        filter: (file) => path.basename(file) !== '.bin',
    });
}

function rm(target) {
    fs.rmSync(target, { recursive: true, force: true });
}

/** 预置数据库：执行全部迁移并写入系统标签（不含管理员，首次启动用初始化链接创建），与 Docker 镜像内的 prisma/dev.db 一致 */
function buildSeedDatabase() {
    log('构建预置数据库');
    const seedDb = path.join(WORK, 'seed.db');
    const scriptsOut = path.join(WORK, 'dist-scripts');
    const env = { DATABASE_URL: `file:${seedDb.split(path.sep).join('/')}` };
    runNodeBin('typescript/bin/tsc', [
        'scripts/rebuild-system-tags.ts', 'scripts/seed-chinese-primary.ts', 'scripts/seed-university-grades.ts', 'scripts/seed-dictionary.ts', '--outDir', scriptsOut,
        '--esModuleInterop', '--resolveJsonModule', '--skipLibCheck', '--module', 'commonjs', '--target', 'ES2022',
    ]);
    runNodeBin('prisma/build/index.js', ['migrate', 'deploy'], { env });
    run(process.execPath, ['scripts/seed-admin.js'], { env });
    run(process.execPath, [path.join(scriptsOut, 'scripts', 'rebuild-system-tags.js')], { env });
    run(process.execPath, [path.join(scriptsOut, 'scripts', 'seed-dictionary.js'), '--if-empty'], { env });
    return seedDb;
}

/** 精简 Prisma 副本，缩小桌面版安装包与 Docker 镜像 */
function pruneBundle() {
    prunePrismaRuntime(path.join(BUNDLE, 'node_modules'));
}

function buildBundle() {
    rm(WORK);
    fs.mkdirSync(WORK, { recursive: true });
    log('生成 Prisma Client');
    runNodeBin('prisma/build/index.js', ['generate']);
    const seedDb = buildSeedDatabase();

    if (!flags.skipBuild) {
        log('构建 Next.js 应用');
        // 与 npm run build 的 prebuild 一致：复制 pdfjs 与 katex 的静态资源到 public/
        run(process.execPath, [path.join(ROOT, 'scripts', 'copy-pdfjs-assets.mjs')]);
        run(process.execPath, [path.join(ROOT, 'scripts', 'copy-katex-assets.mjs')]);
        runNodeBin('next/dist/bin/next', ['build']);
    }
    const standalone = path.join(ROOT, '.next', 'standalone');
    if (!fs.existsSync(path.join(standalone, 'server.js'))) {
        throw new Error('未找到 .next/standalone/server.js，请先执行 npm run build');
    }

    log('组装 dist/bundle');
    rm(BUNDLE);
    copy(standalone, BUNDLE);
    // standalone 仅保留运行时必需的顶层项，移除可能带入的本机配置、数据库及开发目录
    const allowedTopLevel = new Set(['server.js', 'package.json', '.next', 'node_modules']);
    for (const entry of fs.readdirSync(BUNDLE)) {
        if (!allowedTopLevel.has(entry)) rm(path.join(BUNDLE, entry));
    }
    // 外部包别名链接由 launcher.js 在运行时解析（见 installExternalAliasResolver）
    rm(path.join(BUNDLE, '.next', 'node_modules'));

    copy(path.join(ROOT, '.next', 'static'), path.join(BUNDLE, '.next', 'static'));
    copy(path.join(ROOT, 'public'), path.join(BUNDLE, 'public'));
    fs.mkdirSync(path.join(BUNDLE, 'prisma'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'prisma', 'schema.prisma'), path.join(BUNDLE, 'prisma', 'schema.prisma'));
    copy(path.join(ROOT, 'prisma', 'migrations'), path.join(BUNDLE, 'prisma', 'migrations'));
    copy(path.join(ROOT, 'prisma', 'seed-data'), path.join(BUNDLE, 'prisma', 'seed-data'));
    fs.copyFileSync(seedDb, path.join(BUNDLE, 'prisma', 'seed.db'));
    copy(path.join(WORK, 'dist-scripts'), path.join(BUNDLE, 'dist-scripts'));
    // 运行时迁移需要 Prisma CLI 和本平台的 schema 引擎（与 Dockerfile 一致）
    for (const dir of ['.prisma', 'prisma', '@prisma']) {
        copy(path.join(ROOT, 'node_modules', dir), path.join(BUNDLE, 'node_modules', dir));
    }
    pruneBundle();
    fs.copyFileSync(path.join(PACKAGING, 'runtime', 'launcher.js'), path.join(BUNDLE, 'launcher.js'));
    // MIT 许可证要求随软件分发许可证文本，桌面版安装包基于此目录
    fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(BUNDLE, 'LICENSE'));

    const pkg = readJson(path.join(BUNDLE, 'package.json'));
    writeJson(path.join(BUNDLE, 'package.json'), {
        name: pkg.name,
        version,
        private: true,
        description: '错题本服务端（安装包运行时）',
    });
    log(`dist/bundle 已就绪（v${version}）：${fs.readdirSync(BUNDLE).join(', ')}`);
}

function requireBundle() {
    if (!fs.existsSync(path.join(BUNDLE, 'launcher.js'))) {
        throw new Error('未找到 dist/bundle，请先执行 node scripts/package/build.mjs bundle');
    }
}

function buildDesktop() {
    requireBundle();
    const stage = path.join(DIST, 'desktop');
    rm(stage);
    log('准备桌面端工程');
    copy(path.join(PACKAGING, 'desktop'), stage);
    copy(BUNDLE, path.join(stage, 'server'));
    fs.copyFileSync(path.join(ROOT, 'public', 'icons', 'icon.png'), path.join(stage, 'icon.png'));
    run('npm', ['ci', '--no-audit', '--no-fund'], { cwd: stage });
    log('electron-builder 打包');
    run('npx', ['electron-builder', '--publish', 'never', `-c.extraMetadata.version=${version}`, ...flags._], { cwd: stage });
    verifyDesktopOutput(path.join(stage, 'release'));
}

/** electron-builder 的文件过滤规则较多，打包后确认桌面壳与服务端关键文件确实进入安装包 */
export function verifyDesktopOutput(releaseDir) {
    const serverRequired = ['launcher.js', 'server.js', '.next/BUILD_ID', 'node_modules/.prisma/client/index.js', 'prisma/seed.db', 'prisma/seed-data/ecdict-core.ndjson.gz', 'dist-scripts/scripts/seed-chinese-primary.js', 'dist-scripts/scripts/seed-university-grades.js', 'dist-scripts/scripts/seed-dictionary.js', 'dist-scripts/src/lib/vocab/dictionary-seed.js'];
    const desktopPkg = readJson(path.join(PACKAGING, 'desktop', 'package.json'));
    const rawFiles = desktopPkg.build?.fileOptions?.files ?? desktopPkg.build?.files;
    const declaredFiles = Array.isArray(rawFiles) ? rawFiles : [];
    const appRequired = Array.from(new Set([
        'main.js',
        'package.json',
        'icon.png',
        ...declaredFiles.filter((entry) => typeof entry === 'string' && !entry.startsWith('!') && !/[*?!]/.test(entry)),
    ]));
    const roots = [];
    const walk = (dir, depth) => {
        if (depth > 6 || !fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (!entry.isDirectory()) continue;
            const full = path.join(dir, entry.name);
            if (entry.name === 'server' && /^resources$/i.test(path.basename(dir))) {
                roots.push(full);
            } else {
                walk(full, depth + 1);
            }
        }
    };
    walk(releaseDir, 0);
    if (roots.length === 0) {
        throw new Error('未找到 electron-builder 解包目录，安装包内容检查失败');
    }
    for (const root of roots) {
        const missingServer = serverRequired.filter((file) => !fs.existsSync(path.join(root, file)));
        if (missingServer.length > 0) throw new Error(`${root} 缺少文件：${missingServer.join(', ')}`);
        const appRoot = path.join(path.dirname(root), 'app');
        const missingApp = appRequired.filter((file) => !fs.existsSync(path.join(appRoot, file)));
        if (missingApp.length > 0) throw new Error(`${appRoot} 缺少文件：${missingApp.join(', ')}`);
    }
    log(`安装包内容检查通过：${roots.map((r) => path.relative(ROOT, r)).join(', ')}`);
}

const commands = { bundle: buildBundle, desktop: buildDesktop };
// 仅直接运行本文件时执行命令；被测试 import 时不解析命令、不启动构建
const isDirectRun = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
    if (!commands[command]) {
        console.error('用法：node scripts/package/build.mjs <bundle|desktop> [参数]');
        process.exit(1);
    }
    try {
        await commands[command]();
    } catch (error) {
        console.error(`\n[package] ${error.message}`);
        process.exit(1);
    }
}
