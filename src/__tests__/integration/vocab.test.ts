// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ database: undefined as PrismaClient | undefined }));
vi.mock('@/lib/prisma', () => ({ get prisma() { return mocks.database; } }));

import { VocabConflictError, VocabNotFoundError, VocabValidationError } from '@/lib/vocab/errors';
import {
    createBook,
    createWord,
    deleteBook,
    deleteWord,
    ensureDefaultBook,
    listBooks,
    listWords,
    updateBook,
    updateWord,
} from '@/lib/vocab/service';

let database: PrismaClient;
let directory: string;

beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-vocab-service-'));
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
    await database.errorItem.deleteMany();
    await database.knowledgeTag.deleteMany();
    await database.subject.deleteMany();
    await database.user.deleteMany();
});

afterAll(async () => {
    await database?.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
});

async function seedUsers() {
    await database.user.createMany({
        data: [
            { id: 'user-a', email: 'a@example.com', password: 'x', educationStage: 'junior_high' },
            { id: 'user-b', email: 'b@example.com', password: 'x', educationStage: 'primary' },
        ],
    });
}

describe('生词本与单词 service', () => {
    it('默认生词本按用户学段创建，列表带词数与到期数', async () => {
        await seedUsers();
        const book = await ensureDefaultBook('user-a');
        expect(book).toMatchObject({ userId: 'user-a', name: '英语生词', stage: 'junior_high' });
        const again = await ensureDefaultBook('user-a');
        expect(again.id).toBe(book.id);

        await createWord('user-a', {
            bookId: book.id,
            lemma: 'run',
            surface: 'running',
            meaningZh: 'v. 跑',
        });
        const books = await listBooks('user-a');
        expect(books).toHaveLength(1);
        expect(books[0]).toMatchObject({ wordCount: 1, newCount: 1, dueCount: 0 });
    });

    it('创建/改名/删除生词本，并拒绝重名', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: '阅读生词', stage: 'junior_high' });
        expect(book).toMatchObject({ name: '阅读生词', subjectKey: 'english', newPerDay: 15 });
        await expect(createBook('user-a', { name: '阅读生词' })).rejects.toBeInstanceOf(VocabConflictError);
        const renamed = await updateBook('user-a', book.id, { name: '阅读生词 2', newPerDay: 10 });
        expect(renamed).toMatchObject({ name: '阅读生词 2', newPerDay: 10 });
        await deleteBook('user-a', book.id);
        await expect(updateBook('user-a', book.id, { name: 'x' })).rejects.toBeInstanceOf(VocabNotFoundError);
    });

    it('跨用户不能读写生词本/单词', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: 'A 的书' });
        const word = await createWord('user-a', { bookId: book.id, lemma: 'run', surface: 'run', meaningZh: '跑' });
        await expect(listWords('user-b', { bookId: book.id, page: 1, pageSize: 20 })).rejects.toBeInstanceOf(VocabNotFoundError);
        await expect(updateWord('user-b', word.id, { meaningZh: 'x' })).rejects.toBeInstanceOf(VocabNotFoundError);
        await expect(deleteWord('user-b', word.id)).rejects.toBeInstanceOf(VocabNotFoundError);
        await expect(deleteBook('user-b', book.id)).rejects.toBeInstanceOf(VocabNotFoundError);
    });

    it('创建单词写默认状态，重复 lemma 拒绝', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: 'A 的书' });
        const word = await createWord('user-a', {
            bookId: book.id,
            lemma: 'run',
            surface: 'running',
            meaningZh: 'v. 跑',
            sourceText: 'He is running.',
        });
        expect(word).toMatchObject({ status: 'new', reps: 0, lapses: 0, encounterCount: 1 });
        expect(word.dueAt).toBeInstanceOf(Date);
        await expect(createWord('user-a', {
            bookId: book.id,
            lemma: 'run',
            surface: 'ran',
            meaningZh: '跑',
        })).rejects.toBeInstanceOf(VocabConflictError);
        const listed = await listWords('user-a', { bookId: book.id, page: 1, pageSize: 20 });
        expect(listed.items).toHaveLength(1);
        expect(listed.items[0]).toMatchObject({ lemma: 'run', sourceText: 'He is running.' });
    });

    it('来源错题必须属于当前用户', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: 'A 的书' });
        const otherItem = await database.errorItem.create({
            data: { id: 'item-b', userId: 'user-b', originalImageUrl: 'img' },
        });
        await expect(createWord('user-a', {
            bookId: book.id,
            lemma: 'run',
            surface: 'run',
            meaningZh: '跑',
            sourceErrorItemId: otherItem.id,
        })).rejects.toBeInstanceOf(VocabNotFoundError);

        const ownItem = await database.errorItem.create({
            data: { id: 'item-a', userId: 'user-a', originalImageUrl: 'img' },
        });
        const word = await createWord('user-a', {
            bookId: book.id,
            lemma: 'walk',
            surface: 'walk',
            meaningZh: '走',
            sourceErrorItemId: ownItem.id,
        });
        expect(word.sourceErrorItemId).toBe(ownItem.id);
    });

    it('知识点标签只能使用系统标签或自己的标签', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: 'A 的书' });
        const systemTag = await database.knowledgeTag.create({
            data: { id: 'tag-system', name: '一般现在时', subject: 'english', isSystem: true },
        });
        const otherTag = await database.knowledgeTag.create({
            data: { id: 'tag-b', name: 'B 的标签', subject: 'english', userId: 'user-b' },
        });
        const word = await createWord('user-a', {
            bookId: book.id,
            lemma: 'run',
            surface: 'run',
            meaningZh: '跑',
            tagIds: [systemTag.id],
        });
        expect(await database.vocabWord.findUnique({ where: { id: word.id }, include: { tags: true } }))
            .toMatchObject({ tags: [{ id: systemTag.id }] });
        await expect(createWord('user-a', {
            bookId: book.id,
            lemma: 'walk',
            surface: 'walk',
            meaningZh: '走',
            tagIds: [otherTag.id],
        })).rejects.toBeInstanceOf(VocabValidationError);
    });

    it('更新与删除单词', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: 'A 的书' });
        const word = await createWord('user-a', { bookId: book.id, lemma: 'run', surface: 'run', meaningZh: '跑' });
        const updated = await updateWord('user-a', word.id, { meaningZh: 'v. 跑；运行', status: 'mastered' });
        expect(updated).toMatchObject({ meaningZh: 'v. 跑；运行', status: 'mastered' });
        expect(updated.masteredAt).toBeInstanceOf(Date);
        await deleteWord('user-a', word.id);
        expect(await database.vocabWord.findUnique({ where: { id: word.id } })).toBeNull();
    });
});
