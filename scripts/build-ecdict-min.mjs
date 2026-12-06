#!/usr/bin/env node
/**
 * 从 ECDICT 生成项目使用的 NDJSON 词典。
 *
 * 用法：
 *   node scripts/build-ecdict-min.mjs
 *   node scripts/build-ecdict-min.mjs --source-dir ./data/ecdict
 *   node scripts/build-ecdict-min.mjs --full --out ./data/ecdict-full.ndjson.gz
 *
 * 默认从 ECDICT GitHub raw 下载 ecdict.csv 与 lemma.en.txt 到系统临时目录；
 * 生成的核心文件提交到 prisma/seed-data/，全量文件由用户自行保存，不提交。
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { parse } from 'csv-parse';

const ECDICT_URL = 'https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv';
const LEMMA_URL = 'https://raw.githubusercontent.com/skywind3000/ECDICT/master/lemma.en.txt';
const CORE_TAGS = new Set(['zk', 'gk', 'cet4']);
const CORE_MAX_FRQ = 30000;
const DEFAULT_CORE_MAX_ENTRIES = 35000;
const WORD_RE = /^[A-Za-z][A-Za-z' -]{1,29}$/;

function parseArgs(argv) {
    const args = {
        sourceDir: process.env.ECDICT_SOURCE_DIR || path.join(tmpdir(), 'wrong-notebook-ecdict'),
        out: null,
        full: false,
        coreMaxEntries: DEFAULT_CORE_MAX_ENTRIES,
    };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--source-dir') args.sourceDir = argv[++i];
        else if (arg === '--out') args.out = argv[++i];
        else if (arg === '--full') args.full = true;
        else if (arg === '--core-max') args.coreMaxEntries = Number(argv[++i]);
        else if (arg === '--help' || arg === '-h') {
            console.log('用法: node scripts/build-ecdict-min.mjs [--source-dir DIR] [--out FILE] [--full] [--core-max N]');
            process.exit(0);
        } else {
            throw new Error(`未知参数: ${arg}`);
        }
    }
    if (args.full && !args.out) args.out = path.join('data', 'ecdict-full.ndjson.gz');
    if (!args.full && !args.out) args.out = path.join('prisma', 'seed-data', 'ecdict-core.ndjson.gz');
    if (!Number.isFinite(args.coreMaxEntries) || args.coreMaxEntries < 1000) {
        throw new Error('--core-max 必须是 >= 1000 的数字');
    }
    return args;
}

async function sha256File(file) {
    return createHash('sha256').update(await readFile(file)).digest('hex');
}

async function download(url, dest) {
    const response = await fetch(url, { redirect: 'follow' });
    if (!response.ok || !response.body) throw new Error(`下载失败 ${url}: ${response.status}`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(dest));
}

async function ensureSource(sourceDir) {
    await mkdir(sourceDir, { recursive: true });
    const csv = path.join(sourceDir, 'ecdict.csv');
    const lemma = path.join(sourceDir, 'lemma.en.txt');
    if (!existsSync(csv)) {
        console.log(`下载 ECDICT: ${ECDICT_URL}`);
        await download(ECDICT_URL, csv);
    }
    if (!existsSync(lemma)) {
        console.log(`下载 lemma: ${LEMMA_URL}`);
        await download(LEMMA_URL, lemma);
    }
    return { csv, lemma };
}

function parseInteger(value) {
    if (value === undefined || value === null || String(value).trim() === '') return null;
    const parsed = Number.parseInt(String(value), 10);
    return Number.isFinite(parsed) ? parsed : null;
}

function parseTags(value) {
    return String(value ?? '')
        .split(/[\s,]+/)
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean);
}

function frqRank(frq) {
    return frq && frq > 0 ? frq : Number.MAX_SAFE_INTEGER;
}

function isCoreRow(tags, frq) {
    return tags.some((tag) => CORE_TAGS.has(tag)) || (frq !== null && frq > 0 && frq <= CORE_MAX_FRQ);
}

function toEntry(row, lemmaMap) {
    const word = String(row.word ?? '').trim().toLowerCase();
    const translation = String(row.translation ?? '').trim();
    if (!word || !translation || !WORD_RE.test(word)) return null;
    if (!/[A-Za-z]/.test(word) || /\d/.test(word)) return null;
    const tags = parseTags(row.tag);
    const frq = parseInteger(row.frq);
    const bnc = parseInteger(row.bnc);
    return {
        type: 'entry',
        word,
        lemma: lemmaMap.get(word) ?? word,
        phonetic: String(row.phonetic ?? '').trim() || null,
        translation: translation.slice(0, 4000),
        pos: String(row.pos ?? '').trim() || null,
        tags: tags.length ? tags.join(',') : null,
        bnc,
        frq,
        exchange: String(row.exchange ?? '').trim() || null,
        isCore: isCoreRow(tags, frq),
    };
}

async function readCsv(file, onRow) {
    const parser = createReadStream(file).pipe(parse({
        columns: true,
        skip_empty_lines: true,
        relax_quotes: true,
        relax_column_count: true,
    }));
    return new Promise((resolve, reject) => {
        parser.on('data', (row) => {
            try {
                onRow(row);
            } catch (error) {
                parser.destroy(error);
            }
        });
        parser.on('end', resolve);
        parser.on('error', reject);
    });
}

function parseLemmaLine(line) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(';')) return null;
    const arrow = trimmed.indexOf('->');
    if (arrow < 0) return null;
    const left = trimmed.slice(0, arrow).trim();
    const right = trimmed.slice(arrow + 2).trim();
    const lemma = left.split('/')[0].trim().toLowerCase();
    if (!lemma || !WORD_RE.test(lemma)) return null;
    const forms = right.split(',')
        .map((form) => form.trim().toLowerCase())
        .filter((form) => form && form !== lemma && WORD_RE.test(form) && !/\d/.test(form));
    return { lemma, forms };
}

async function loadLemmaMap(file) {
    const content = await readFile(file, 'utf8');
    const map = new Map();
    for (const line of content.split(/\r?\n/)) {
        const parsed = parseLemmaLine(line);
        if (!parsed) continue;
        for (const form of parsed.forms) {
            // lemma.en.txt 按词频排序；同一词形映射到多个 lemma 时保留首个（最高频）。
            if (!map.has(form)) map.set(form, parsed.lemma);
        }
    }
    return map;
}

function writeLine(stream, value) {
    return new Promise((resolve, reject) => {
        const ok = stream.write(`${JSON.stringify(value)}\n`, (error) => {
            if (error) reject(error);
        });
        if (ok) resolve();
        else stream.once('drain', resolve);
    });
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const source = await ensureSource(args.sourceDir);
    const lemmaMap = await loadLemmaMap(source.lemma);
    const entries = [];
    const seen = new Set();
    let skipped = 0;

    await readCsv(source.csv, (row) => {
        const entry = toEntry(row, lemmaMap);
        if (!entry) {
            skipped += 1;
            return;
        }
        if (!args.full && !entry.isCore) return;
        if (seen.has(entry.word)) return;
        seen.add(entry.word);
        entries.push(entry);
    });

    let selected;
    if (args.full) {
        selected = entries;
    } else {
        const core = entries.filter((entry) => entry.isCore);
        core.sort((left, right) => frqRank(left.frq) - frqRank(right.frq) || left.word.localeCompare(right.word));
        selected = core.slice(0, args.coreMaxEntries);
        if (selected.length < 25000) {
            console.warn(`核心词只有 ${selected.length} 条，低于预期 25000；请检查筛选条件。`);
        }
    }

    const selectedWords = new Set(selected.map((entry) => entry.word));
    const coreLemmas = new Set(selected.filter((entry) => entry.isCore).map((entry) => entry.lemma));
    const forms = [];
    for (const [form, lemma] of lemmaMap) {
        if (args.full || selectedWords.has(lemma)) {
            forms.push({ type: 'form', form, lemma, isCore: coreLemmas.has(lemma) });
        }
    }

    await mkdir(path.dirname(args.out), { recursive: true });
    const gzip = createGzip({ level: 9 });
    const out = createWriteStream(args.out);
    const finished = pipeline(gzip, out);
    for (const entry of selected) await writeLine(gzip, entry);
    for (const form of forms) await writeLine(gzip, form);
    gzip.end();
    await finished;

    const manifest = {
        generatedAt: new Date().toISOString(),
        source: {
            ecdict: { url: ECDICT_URL, sha256: await sha256File(source.csv), bytes: (await stat(source.csv)).size },
            lemma: { url: LEMMA_URL, sha256: await sha256File(source.lemma), bytes: (await stat(source.lemma)).size },
        },
        coreTags: [...CORE_TAGS],
        coreMaxFrq: CORE_MAX_FRQ,
        coreMaxEntries: args.coreMaxEntries,
        full: args.full,
        entries: selected.length,
        forms: forms.length,
        totalLines: selected.length + forms.length,
        skippedRows: skipped,
        selectedWords: selectedWords.size,
    };
    const manifestPath = args.out.replace(/\.ndjson\.gz$/, '.manifest.json');
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify({ out: args.out, manifest: manifestPath, ...manifest }, null, 2));
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
