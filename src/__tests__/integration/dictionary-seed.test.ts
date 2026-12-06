// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDictionary } from '@/lib/vocab/dictionary-seed';

let database: PrismaClient;
let directory: string;
let coreFile: string;
let fullFile: string;

const CORE_LINES = [
    { type: 'entry', word: 'run', lemma: 'run', phonetic: 'rʌn', translation: 'v. 跑', pos: 'v.', tags: 'zk,gk', bnc: 10, frq: 100, exchange: 'p:ran/d:run/i:running/3:runs', isCore: true },
    { type: 'entry', word: 'walk', lemma: 'walk', phonetic: null, translation: 'v. 走', pos: null, tags: 'zk', bnc: 20, frq: 200, exchange: null, isCore: true },
    { type: 'entry', word: 'rare', lemma: 'rare', phonetic: null, translation: 'adj. 稀有的', pos: null, tags: null, bnc: null, frq: 90000, exchange: null, isCore: false },
    { type: 'form', form: 'running', lemma: 'run', isCore: true },
    { type: 'form', form: 'walked', lemma: 'walk', isCore: true },
    { type: 'form', form: 'rarer', lemma: 'rare', isCore: false },
];

function writeNdjson(file: string, lines: unknown[]) {
    writeFileSync(file, gzipSync(lines.map((line) => JSON.stringify(line)).join('\n')));
}

beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-dictionary-seed-'));
    const url = `file:${join(directory, 'test.db')}`;
    execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
        env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe',
    });
    database = new PrismaClient({ datasources: { db: { url } } });
    coreFile = join(directory, 'core.ndjson.gz');
    fullFile = join(directory, 'full.ndjson.gz');
    writeNdjson(coreFile, CORE_LINES);
    writeNdjson(fullFile, [...CORE_LINES, { type: 'entry', word: 'extra', lemma: 'extra', translation: 'adj. 额外的', isCore: false }]);
}, 120000);

beforeEach(async () => {
    await database.dictionaryForm.deleteMany();
    await database.dictionaryEntry.deleteMany();
});

afterAll(async () => {
    await database?.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
});

describe('词典 seed', () => {
    it('核心模式只导入 isCore 词条与词形', async () => {
        const result = await seedDictionary(database, { mode: 'core', file: coreFile, batchSize: 1 });
        expect(result).toMatchObject({ entries: 2, forms: 2, skipped: false });
        expect(await database.dictionaryEntry.findMany({ orderBy: { word: 'asc' } })).toMatchObject([
            { word: 'run', isCore: true },
            { word: 'walk', isCore: true },
        ]);
        expect(await database.dictionaryForm.findMany({ orderBy: { form: 'asc' } })).toMatchObject([
            { form: 'running', lemma: 'run' },
            { form: 'walked', lemma: 'walk' },
        ]);
    });

    it('重复导入与 ifEmpty 都会跳过已有数据', async () => {
        await seedDictionary(database, { mode: 'core', file: coreFile });
        const second = await seedDictionary(database, { mode: 'core', file: coreFile });
        expect(second.entries).toBe(0);
        expect(second.forms).toBe(0);
        expect(await database.dictionaryEntry.count()).toBe(2);
        const empty = await seedDictionary(database, { mode: 'core', file: coreFile, ifEmpty: true });
        expect(empty.skipped).toBe(true);
    });

    it('force 会清空对应模式的数据后重导', async () => {
        await seedDictionary(database, { mode: 'full', file: fullFile });
        expect(await database.dictionaryEntry.count()).toBe(4);
        const forced = await seedDictionary(database, { mode: 'core', file: coreFile, force: true });
        expect(forced).toMatchObject({ entries: 2, forms: 2 });
        expect(await database.dictionaryEntry.count()).toBe(2);
        expect(await database.dictionaryEntry.findFirst({ where: { word: 'rare' } })).toBeNull();
    });

    it('全量导入不覆盖已有核心词，ifNoFull 会跳过', async () => {
        await seedDictionary(database, { mode: 'core', file: coreFile });
        const full = await seedDictionary(database, { mode: 'full', file: fullFile });
        expect(full.entries).toBe(2);
        expect(await database.dictionaryEntry.findUnique({ where: { word: 'run' } })).toMatchObject({ isCore: true });
        expect(await database.dictionaryEntry.findUnique({ where: { word: 'extra' } })).toMatchObject({ isCore: false });
        const skipped = await seedDictionary(database, { mode: 'full', file: fullFile, ifNoFull: true });
        expect(skipped.skipped).toBe(true);
    });

    it('核心模式把已有非核心词升级为核心词', async () => {
        await seedDictionary(database, { mode: 'full', file: fullFile });
        expect(await database.dictionaryEntry.findUnique({ where: { word: 'run' } })).toMatchObject({ isCore: true });
        // 先手动降级，模拟曾经只导入全量
        await database.dictionaryEntry.update({ where: { word: 'run' }, data: { isCore: false } });
        const result = await seedDictionary(database, { mode: 'core', file: coreFile });
        expect(result.updatedEntries).toBe(1);
        expect(await database.dictionaryEntry.findUnique({ where: { word: 'run' } })).toMatchObject({ isCore: true });
    });

    it('损坏行会跳过而不阻断导入', async () => {
        const broken = join(directory, 'broken.ndjson.gz');
        writeFileSync(broken, gzipSync([
            JSON.stringify(CORE_LINES[0]),
            'not json',
            JSON.stringify({ type: 'entry', word: 1 }),
            JSON.stringify(CORE_LINES[3]),
        ].join('\n')));
        const result = await seedDictionary(database, { mode: 'core', file: broken });
        expect(result.entries).toBe(1);
        expect(result.forms).toBe(1);
    });
});
