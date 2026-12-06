#!/usr/bin/env node
/**
 * 构建前把 katex 的样式与字体复制到 public/katex/，
 * 供打印/导出试卷的静态 HTML 通过同源路径加载（见 src/lib/exam/exam-print.ts）。
 *
 * 由 npm 的 predev / prebuild 自动执行，安装包构建（scripts/package/build.mjs）
 * 直接调用 next build 前也会执行；也可手动运行：node scripts/copy-katex-assets.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KATEX_DIST = path.join(ROOT, "node_modules", "katex", "dist");
const OUT_DIR = path.join(ROOT, "public", "katex");

if (!fs.existsSync(KATEX_DIST)) {
    throw new Error(`未找到 katex 目录：${KATEX_DIST}（请先 npm ci）`);
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.copyFileSync(path.join(KATEX_DIST, "katex.min.css"), path.join(OUT_DIR, "katex.min.css"));
fs.cpSync(path.join(KATEX_DIST, "fonts"), path.join(OUT_DIR, "fonts"), { recursive: true });
console.log(`[copy-katex-assets] katex.min.css 与 fonts → public/katex/（${fs.readdirSync(path.join(OUT_DIR, "fonts")).length} 个字体文件）`);
