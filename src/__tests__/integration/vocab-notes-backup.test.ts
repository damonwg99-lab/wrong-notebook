// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ database: undefined as PrismaClient | undefined }));
vi.mock('@/lib/prisma', () => ({ get prisma() { return mocks.database; } }));

import type { BackupImportContext } from '@/lib/backup-extensions';
import { BACKUP_EXTENSIONS } from '@/lib/backup-extensions';
import { notesBackupExtension } from '@/lib/backup/notes-extension';
import { vocabBackupExtension } from '@/lib/backup/vocab-extension';
import '@/lib/backup/register-fork-extensions';

let database: PrismaClient;
let directory: string;

beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-notes-backup-'));
    const url = `file:${join(directory, 'test.db')}`;
    execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
        env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe',
    });
    database = new PrismaClient({ datasources: { db: { url } } });
    mocks.database = database;
}, 120000);

beforeEach(async () => {
    await database.vocabReviewLog.deleteMany();
    await database.vocabWord.deleteMany();
    await database.vocabBook.deleteMany();
    await database.knownWord.deleteMany();
    await database.noteImage.deleteMany();
    await database.note.deleteMany();
    await database.dictionaryForm.deleteMany();
    await database.dictionaryEntry.deleteMany();
    await database.errorItem.deleteMany();
    await database.knowledgeTag.deleteMany();
    await database.subject.deleteMany();
    await database.user.deleteMany();
});

afterAll(async () => {
    await database?.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
});

function importContext(overrides: Partial<BackupImportContext> = {}): BackupImportContext {
    return {
        tx: database as unknown as BackupImportContext['tx'],
        userIdMap: (id) => id,
        subjectIdMap: new Map(),
        errorItemIdMap: new Map(),
        tagIdMap: new Map(),
        examPaperIdMap: new Map(),
        examQuestionIdMap: new Map(),
        ...overrides,
    };
}

async function seedUsers() {
    await database.user.createMany({
        data: [
            { id: 'child', email: 'child@example.com', password: 'x', name: '老大' },
            { id: 'parent', email: 'parent@example.com', password: 'x', name: '妈妈', role: 'admin' },
        ],
    });
}

describe('生词/笔记备份扩展', () => {
    it('注册扩展且导出-导入往返保留生词、日志、已知词与标签', async () => {
        expect(BACKUP_EXTENSIONS.map((extension) => extension.key)).toEqual(expect.arrayContaining(['vocab', 'notes']));
        await seedUsers();
        const tag = await database.knowledgeTag.create({ data: { id: 'tag-1', name: '一般现在时', subject: 'english', isSystem: true } });
        const book = await database.vocabBook.create({ data: { id: 'book-1', userId: 'child', name: '英语生词' } });
        const word = await database.vocabWord.create({
            data: {
                id: 'word-1', bookId: book.id, userId: 'child', lemma: 'run', surface: 'running', meaningZh: '跑',
                status: 'review', reps: 2, lapses: 1, dueAt: new Date('2026-12-08'), sourceText: 'He is running.',
                tags: { connect: [{ id: tag.id }] },
            },
        });
        await database.vocabReviewLog.create({
            data: { id: 'log-1', wordId: word.id, userId: 'child', rating: 'good', state: 'review', intervalDays: 2 },
        });
        await database.knownWord.create({ data: { id: 'known-1', userId: 'child', lemma: 'apple' } });

        const exported = await vocabBackupExtension.export({ userIds: ['child'] }) as {
            books: Array<Record<string, unknown>>; words: Array<Record<string, unknown>>; reviews: Array<Record<string, unknown>>; knownWords: Array<Record<string, unknown>>;
        };
        expect(exported.books).toHaveLength(1);
        expect(exported.words).toHaveLength(1);
        expect(exported.reviews).toHaveLength(1);
        expect(exported.knownWords).toHaveLength(1);
        expect(exported.words[0]).toMatchObject({ tagIds: [tag.id], tagNames: ['一般现在时'] });

        await database.vocabReviewLog.deleteMany();
        await database.vocabWord.deleteMany();
        await database.vocabBook.deleteMany();
        await database.knownWord.deleteMany();

        const imported = await vocabBackupExtension.import(importContext({ tagIdMap: new Map() }), { version: 1, data: exported });
        expect(imported).toBe(4);
        const words = await database.vocabWord.findMany({ include: { tags: true } });
        expect(words).toHaveLength(1);
        expect(words[0]).toMatchObject({ lemma: 'run', status: 'review', reps: 2, lapses: 1 });
        expect(words[0].tags.map((entry) => entry.name)).toEqual(['一般现在时']);
        expect(await database.vocabReviewLog.count()).toBe(1);
        expect(await database.knownWord.count()).toBe(1);
    });

    it('笔记往返保留来源、标签、记录人，并重写正文图片 token', async () => {
        await seedUsers();
        const tag = await database.knowledgeTag.create({ data: { id: 'tag-2', name: '分数', subject: 'math', isSystem: true } });
        const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        const note = await database.note.create({
            data: {
                id: 'note-1', userId: 'child', createdByUserId: 'parent', kind: 'reading',
                title: '阅读摘抄', content: '![x](note-image:img-1)', ocrText: 'OCR', sourceLabel: '《The Happy Prince》',
                sourceDate: new Date('2026-12-01'), tags: { connect: [{ id: tag.id }] },
                images: { create: [{ id: 'img-1', ref: png, mimeType: 'image/png', order: 0, inline: true }] },
            },
        });
        expect(note.id).toBe('note-1');

        const exported = await notesBackupExtension.export({ userIds: ['child'] }) as { notes: Array<Record<string, unknown>> };
        expect(exported.notes).toHaveLength(1);
        expect(exported.notes[0]).toMatchObject({ createdByUserId: 'parent', tagNames: ['分数'], sourceLabel: '《The Happy Prince》' });

        await database.noteImage.deleteMany();
        await database.note.deleteMany();

        const imported = await notesBackupExtension.import(importContext({ userIdMap: (id) => id === 'parent' ? undefined : id }), { version: 1, data: exported });
        expect(imported).toBe(1);
        const restored = await database.note.findFirstOrThrow({ include: { images: true, tags: true } });
        expect(restored).toMatchObject({ userId: 'child', createdByUserId: 'child', title: '阅读摘抄', ocrText: 'OCR' });
        expect(restored.tags.map((entry) => entry.name)).toEqual(['分数']);
        expect(restored.images).toHaveLength(1);
        expect(restored.content).toContain(`note-image:${restored.images[0].id}`);
        expect(restored.content).not.toContain('note-image:img-1');
    });
});
