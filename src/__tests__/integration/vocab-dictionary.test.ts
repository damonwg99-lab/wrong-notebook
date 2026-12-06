// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ database: undefined as PrismaClient | undefined }));
vi.mock('@/lib/prisma', () => ({ get prisma() { return mocks.database; } }));

import { lookupWord, lookupWords } from '@/lib/vocab/dictionary';

let database: PrismaClient;
let directory: string;

beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-vocab-dictionary-'));
    const url = `file:${join(directory, 'test.db')}`;
    execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
        env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe',
    });
    database = new PrismaClient({ datasources: { db: { url } } });
    mocks.database = database;
}, 120000);

afterAll(async () => {
    await database?.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
});

describe('本地词典查询', () => {
    beforeAll(async () => {
        await database.dictionaryEntry.createMany({
            data: [
                { word: 'run', lemma: 'run', translation: 'v. 跑；运行', pos: 'v.', tags: 'zk,gk', frq: 100, isCore: true },
                { word: 'study', lemma: 'study', translation: 'v. 学习', tags: 'zk', frq: 200, isCore: true },
                { word: 'box', lemma: 'box', translation: 'n. 盒子', frq: 300, isCore: true },
                { word: 'make', lemma: 'make', translation: 'v. 制作', frq: 400, isCore: true },
                { word: 'walk', lemma: 'walk', translation: 'v. 走', frq: 500, isCore: true },
            ],
        });
        await database.dictionaryForm.createMany({
            data: [
                { form: 'running', lemma: 'run', isCore: true },
                { form: 'ran', lemma: 'run', isCore: true },
                { form: 'studies', lemma: 'study', isCore: true },
                { form: 'boxes', lemma: 'box', isCore: true },
                { form: 'making', lemma: 'make', isCore: true },
                { form: 'walked', lemma: 'walk', isCore: true },
            ],
        });
    });

    it('精确词条与词形表都能命中 lemma', async () => {
        await expect(lookupWord('run')).resolves.toMatchObject({ word: 'run', lemma: 'run', meaningZh: 'v. 跑；运行' });
        await expect(lookupWord('Running')).resolves.toMatchObject({ word: 'run', lemma: 'run' });
        await expect(lookupWord('ran')).resolves.toMatchObject({ word: 'run', lemma: 'run' });
        await expect(lookupWord('making')).resolves.toMatchObject({ word: 'make', lemma: 'make' });
    });

    it('词形表缺失时用后缀兜底', async () => {
        await expect(lookupWord('studied')).resolves.toMatchObject({ word: 'study', lemma: 'study' });
        await expect(lookupWord('walking')).resolves.toMatchObject({ word: 'walk', lemma: 'walk' });
    });

    it('未知词返回 null', async () => {
        await expect(lookupWord('zzzzunknown')).resolves.toBeNull();
        await expect(lookupWord('')).resolves.toBeNull();
    });

    it('批量查询按归一化形式返回，并解析标签', async () => {
        const result = await lookupWords(['Running', 'boxes', 'unknown']);
        expect(result.get('running')).toMatchObject({ lemma: 'run', tags: ['zk', 'gk'], isCore: true });
        expect(result.get('boxes')).toMatchObject({ lemma: 'box' });
        expect(result.has('unknown')).toBe(false);
    });
});
