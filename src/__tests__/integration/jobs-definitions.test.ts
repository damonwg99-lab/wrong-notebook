// @vitest-environment node
/**
 * 内置任务定义：生词提取只返回候选词；笔记 OCR 成功/失败都落库并给出跳转。
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    prisma: undefined as PrismaClient | undefined,
    analyzeNote: vi.fn(),
    recognizeText: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ get prisma() { return mocks.prisma; } }));
vi.mock('next/server', () => ({ after: () => undefined }));
vi.mock('@/lib/logger', () => ({ createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));
vi.mock('@/lib/ai', () => ({
    getAIService: async () => ({
        analyzeNote: mocks.analyzeNote,
        recognizeText: mocks.recognizeText,
    }),
}));
vi.mock('@/lib/media/persist', () => ({
    persistImageValue: async (value: string) => value,
    resolveImageToDataUrl: async () => 'data:image/png;base64,aGVsbG8=',
}));

import '@/lib/jobs/definitions';
import { createJob } from '@/lib/jobs/create';
import { runJob } from '@/lib/jobs/runner';

const IMAGE = 'data:image/png;base64,aGVsbG8=';

let database: PrismaClient;
let directory: string;

beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-job-defs-'));
    const url = `file:${join(directory, 'test.db')}`;
    execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
        env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe',
    });
    database = new PrismaClient({ datasources: { db: { url } } });
    mocks.prisma = database;
}, 120000);

beforeEach(async () => {
    mocks.analyzeNote.mockReset();
    mocks.recognizeText.mockReset();
    await database.asyncJob.deleteMany();
    await database.noteImage.deleteMany();
    await database.note.deleteMany();
    await database.knowledgeTag.deleteMany();
    await database.vocabWord.deleteMany();
    await database.vocabBook.deleteMany();
    await database.knownWord.deleteMany();
    await database.user.deleteMany();
    await database.user.create({ data: { id: 'student', email: 'student@example.com', password: 'x', name: '学生' } });
    await database.knowledgeTag.create({ data: { id: 'tag-func', name: '函数', subject: 'math', isSystem: true } });
});

afterAll(async () => {
    await database?.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
});

describe('内置异步任务', () => {
    it('笔记 OCR 成功时自动创建笔记、图片与跳转链接', async () => {
        mocks.analyzeNote.mockResolvedValue({ title: '二次函数', text: '顶点式', summary: '摘要', tags: ['函数'] });
        const user = await database.user.findUniqueOrThrow({ where: { id: 'student' } });
        const job = await createJob(user, user.id, {
            kind: 'note.ocr',
            input: { imageBase64: IMAGE, mimeType: 'image/png' },
        });
        await runJob(job.id);

        const stored = await database.asyncJob.findUniqueOrThrow({ where: { id: job.id } });
        expect(stored.status).toBe('succeeded');
        expect(stored.entityType).toBe('note');
        expect(stored.link).toBe(`/notes/${stored.entityId}?edit=1`);
        const note = await database.note.findUniqueOrThrow({ where: { id: stored.entityId! }, include: { images: true, tags: true } });
        expect(note.title).toBe('二次函数');
        expect(note.content).toBe('顶点式');
        expect(note.ocrText).toBe('顶点式');
        expect(note.images).toHaveLength(1);
        expect(note.tags.map((tag) => tag.name)).toEqual(['函数']);
    });

    it('笔记 OCR 失败时保留图片并创建可编辑笔记', async () => {
        mocks.analyzeNote.mockRejectedValue(new Error('AI_TIMEOUT'));
        const user = await database.user.findUniqueOrThrow({ where: { id: 'student' } });
        const job = await createJob(user, user.id, {
            kind: 'note.ocr',
            input: { imageBase64: IMAGE, mimeType: 'image/png' },
        });
        await runJob(job.id);

        const stored = await database.asyncJob.findUniqueOrThrow({ where: { id: job.id } });
        expect(stored.status).toBe('failed');
        expect(stored.error).toContain('OCR_FAILED');
        expect(stored.entityId).toBeTruthy();
        expect(stored.link).toBe(`/notes/${stored.entityId}?edit=1`);
        const note = await database.note.findUniqueOrThrow({ where: { id: stored.entityId! }, include: { images: true } });
        expect(note.images).toHaveLength(1);
        expect(note.ocrText).toBeNull();
    });

    it('重试失败的笔记任务复用已有笔记，不重复创建', async () => {
        mocks.analyzeNote.mockRejectedValueOnce(new Error('AI_TIMEOUT'));
        const user = await database.user.findUniqueOrThrow({ where: { id: 'student' } });
        const job = await createJob(user, user.id, {
            kind: 'note.ocr',
            input: { imageBase64: IMAGE, mimeType: 'image/png' },
        });
        await runJob(job.id);
        const first = await database.asyncJob.findUniqueOrThrow({ where: { id: job.id } });
        const firstNoteId = first.entityId!;
        expect(await database.note.count()).toBe(1);

        await database.asyncJob.update({ where: { id: job.id }, data: { status: 'queued', error: null, finishedAt: null } });
        mocks.analyzeNote.mockResolvedValueOnce({ title: '重新识别', text: '正文', summary: '', tags: [] });
        await runJob(job.id);

        const second = await database.asyncJob.findUniqueOrThrow({ where: { id: job.id } });
        expect(second.status).toBe('succeeded');
        expect(second.entityId).toBe(firstNoteId);
        expect(await database.note.count()).toBe(1);
        expect((await database.note.findUniqueOrThrow({ where: { id: firstNoteId } })).title).toBe('重新识别');
    });

    it('生词任务只返回候选词，不自动写入生词本', async () => {
        mocks.recognizeText.mockResolvedValue({ text: 'The quick brown fox jumps over the lazy dog.' });
        const book = await database.vocabBook.create({ data: { id: 'book-1', userId: 'student', name: '默认生词本' } });
        const user = await database.user.findUniqueOrThrow({ where: { id: 'student' } });
        const job = await createJob(user, user.id, {
            kind: 'vocab.extract',
            input: { imageBase64: IMAGE, mimeType: 'image/png', bookId: book.id },
        });
        await runJob(job.id);

        const stored = await database.asyncJob.findUniqueOrThrow({ where: { id: job.id } });
        expect(stored.status).toBe('succeeded');
        expect(JSON.parse(stored.result ?? '{}')).toMatchObject({ candidates: expect.any(Array) });
        expect(await database.vocabWord.count()).toBe(0);
    });
});
