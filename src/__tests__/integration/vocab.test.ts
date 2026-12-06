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
import { bulkAddWords, extractCandidates, markKnownWord } from '@/lib/vocab/extract';
import { getDueQueue, submitReview } from '@/lib/vocab/review';
import { getVocabStats } from '@/lib/vocab/stats';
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
    await database.dictionaryForm.deleteMany();
    await database.dictionaryEntry.deleteMany();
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

    it('共享错题本里的错题可以作为生词来源', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: 'A 的书' });
        const sharedSubject = await database.subject.create({
            data: { id: 'subject-shared', name: '英语', userId: 'user-b', subjectKey: 'english' },
        });
        await database.notebookShare.create({
            data: { subjectId: sharedSubject.id, memberId: 'user-a', invitedById: 'user-b', role: 'edit', status: 'active' },
        });
        const item = await database.errorItem.create({
            data: { id: 'item-shared', userId: 'user-b', subjectId: sharedSubject.id, originalImageUrl: 'img', questionText: 'He is running.' },
        });
        const word = await createWord('user-a', {
            bookId: book.id,
            lemma: 'run',
            surface: 'running',
            meaningZh: '跑',
            sourceErrorItemId: item.id,
        });
        expect(word.sourceErrorItemId).toBe(item.id);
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

    it('从英语错题与阅读笔记提取候选词，跨用户不可见', async () => {
        await seedUsers();
        await database.dictionaryEntry.createMany({
            data: [
                { word: 'run', lemma: 'run', translation: 'v. 跑', tags: 'gk', frq: 500, isCore: true },
                { word: 'quick', lemma: 'quick', translation: 'adj. 快的', tags: 'gk', frq: 600, isCore: true },
                { word: 'mystery', lemma: 'mystery', translation: 'n. 谜', tags: 'gk', frq: 700, isCore: true },
            ],
        });
        await database.dictionaryForm.createMany({
            data: [
                { form: 'running', lemma: 'run', isCore: true },
                { form: 'quickly', lemma: 'quick', isCore: true },
            ],
        });
        const item = await database.errorItem.create({
            data: {
                id: 'item-a',
                userId: 'user-a',
                originalImageUrl: 'img',
                questionText: 'He is running quickly. The mystery box.',
            },
        });
        const book = await createBook('user-a', { name: 'A 的书' });
        const extracted = await extractCandidates('user-a', { kind: 'errorItem', id: item.id }, { bookId: book.id });
        expect(extracted.candidates.map((candidate) => candidate.lemma)).toEqual(expect.arrayContaining(['run', 'quick', 'mystery']));
        const run = extracted.candidates.find((candidate) => candidate.lemma === 'run')!;
        expect(run).toMatchObject({ surface: 'running', occurrences: 1 });
        expect(run.sourceText).toContain('running');

        const note = await database.note.create({
            data: { id: 'note-a', userId: 'user-a', kind: 'reading', title: '阅读', content: 'A mystery story about running.' },
        });
        const fromNote = await extractCandidates('user-a', { kind: 'note', id: note.id });
        expect(fromNote.candidates.map((candidate) => candidate.lemma)).toEqual(expect.arrayContaining(['mystery', 'run']));

        await expect(extractCandidates('user-b', { kind: 'errorItem', id: item.id })).rejects.toBeInstanceOf(VocabNotFoundError);
        await expect(extractCandidates('user-b', { kind: 'note', id: note.id })).rejects.toBeInstanceOf(VocabNotFoundError);
    });

    it('批量加入生词、跳过重复，并支持标记已知', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: 'A 的书' });
        const words = [
            { surface: 'running', lemma: 'run', phonetic: null, pos: null, meaningZh: '跑', tags: ['gk'], occurrences: 2, inGrade: false, exampleEn: null, exampleZh: null, sourceText: 'He is running.' },
            { surface: 'mystery', lemma: 'mystery', phonetic: null, pos: null, meaningZh: '谜', tags: ['gk'], occurrences: 1, inGrade: false, exampleEn: null, exampleZh: null, sourceText: 'A mystery.' },
        ];
        const first = await bulkAddWords('user-a', { bookId: book.id, words });
        expect(first).toEqual({ added: 2, skipped: 0 });
        const second = await bulkAddWords('user-a', { bookId: book.id, words });
        expect(second).toEqual({ added: 0, skipped: 2 });
        const listed = await listWords('user-a', { bookId: book.id, page: 1, pageSize: 20 });
        expect(listed.items.find((word) => word.lemma === 'run')).toMatchObject({ encounterCount: 2, sourceText: 'He is running.' });

        const known = await markKnownWord('user-a', 'run');
        expect(known.updated).toBe(1);
        expect(await database.knownWord.findUnique({ where: { userId_lemma: { userId: 'user-a', lemma: 'run' } } })).not.toBeNull();
        expect(await database.vocabWord.findFirst({ where: { userId: 'user-a', lemma: 'run' } })).toMatchObject({ status: 'mastered' });
        const afterKnown = await bulkAddWords('user-a', { bookId: book.id, words: [words[0]] });
        expect(afterKnown).toEqual({ added: 0, skipped: 1 });
    });

    it('今日队列按每本 newPerDay 限制新词，并包含到期复习词', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: 'A 的书', newPerDay: 2 });
        for (const lemma of ['one', 'two', 'three']) {
            await createWord('user-a', { bookId: book.id, lemma, surface: lemma, meaningZh: lemma });
        }
        const first = await getDueQueue('user-a', { bookId: book.id });
        expect(first).toMatchObject({ newCount: 2, dueCount: 0, total: 2 });
        expect(first.words).toHaveLength(2);

        const reviewWord = await createWord('user-a', { bookId: book.id, lemma: 'four', surface: 'four', meaningZh: '四' });
        await database.vocabWord.update({
            where: { id: reviewWord.id },
            data: { status: 'review', dueAt: new Date(Date.now() - 86400000) },
        });
        const second2 = await getDueQueue('user-a', { bookId: book.id });
        expect(second2).toMatchObject({ newCount: 2, dueCount: 1, total: 3 });
        expect(second2.words.map((word) => word.lemma)).toEqual(expect.arrayContaining(['four']));
        const countOnly = await getDueQueue('user-a', { bookId: book.id, countOnly: true });
        expect(countOnly.words).toEqual([]);
        expect(countOnly.total).toBe(3);

        // 复习完今天的新词额度后，刷新不应继续出现下一批新词
        for (const word of first.words) await submitReview('user-a', word.id, 'good');
        const afterReview = await getDueQueue('user-a', { bookId: book.id });
        expect(afterReview.newCount).toBe(0);
        expect(afterReview.words.filter((word) => word.status === 'new')).toHaveLength(0);
    });

    it('提交评分更新到期、状态和复习日志，并拒绝跨用户', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: 'A 的书' });
        const word = await createWord('user-a', { bookId: book.id, lemma: 'run', surface: 'run', meaningZh: '跑' });
        const reviewed = await submitReview('user-a', word.id, 'good');
        expect(reviewed.nextDueAt.getTime()).toBeGreaterThan(Date.now());
        expect(reviewed.word).toMatchObject({ reps: 1, status: 'review' });
        const logs = await database.vocabReviewLog.findMany({ where: { wordId: word.id } });
        expect(logs).toHaveLength(1);
        expect(logs[0]).toMatchObject({ rating: 'good', userId: 'user-a' });
        await expect(submitReview('user-b', word.id, 'good')).rejects.toBeInstanceOf(VocabNotFoundError);
    });

    it('连续重来标记难词，达到稳定性阈值后标记已掌握', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: 'A 的书' });
        const word = await createWord('user-a', { bookId: book.id, lemma: 'hard', surface: 'hard', meaningZh: '难' });
        await submitReview('user-a', word.id, 'good');
        for (let index = 0; index < 4; index += 1) {
            await submitReview('user-a', word.id, 'again');
        }
        const leech = await database.vocabWord.findUnique({ where: { id: word.id } });
        expect(leech?.isLeech).toBe(true);

        const master = await createWord('user-a', { bookId: book.id, lemma: 'easy', surface: 'easy', meaningZh: '易' });
        await database.vocabWord.update({
            where: { id: master.id },
            data: { status: 'review', stability: 31, difficulty: 5, reps: 3, dueAt: new Date(Date.now() - 86400000) },
        });
        const result = await submitReview('user-a', master.id, 'good');
        expect(result.word.status).toBe('mastered');
        expect(result.word.masteredAt).toBeInstanceOf(Date);
    });

    it('统计词数、状态、今日到期、今日复习与连续天数', async () => {
        await seedUsers();
        const book = await createBook('user-a', { name: 'A 的书' });
        const words = await Promise.all([
            createWord('user-a', { bookId: book.id, lemma: 'new', surface: 'new', meaningZh: '新' }),
            createWord('user-a', { bookId: book.id, lemma: 'learn', surface: 'learn', meaningZh: '学' }),
            createWord('user-a', { bookId: book.id, lemma: 'review', surface: 'review', meaningZh: '复习' }),
            createWord('user-a', { bookId: book.id, lemma: 'master', surface: 'master', meaningZh: '掌握' }),
        ]);
        const yesterday = new Date(Date.now() - 86400000);
        await database.vocabWord.update({ where: { id: words[1].id }, data: { status: 'learning', dueAt: yesterday, isLeech: true } });
        await database.vocabWord.update({ where: { id: words[2].id }, data: { status: 'review', dueAt: new Date(Date.now() + 86400000) } });
        await database.vocabWord.update({ where: { id: words[3].id }, data: { status: 'mastered' } });
        await database.vocabReviewLog.createMany({
            data: [
                { wordId: words[1].id, userId: 'user-a', rating: 'good', reviewedAt: new Date() },
                { wordId: words[1].id, userId: 'user-a', rating: 'good', reviewedAt: yesterday },
                { wordId: words[1].id, userId: 'user-a', rating: 'good', reviewedAt: new Date(Date.now() - 2 * 86400000) },
            ],
        });
        const stats = await getVocabStats('user-a', book.id);
        expect(stats).toMatchObject({
            total: 4,
            new: 1,
            learning: 1,
            review: 1,
            mastered: 1,
            leech: 1,
            dueToday: 1,
            reviewedToday: 1,
            streak: 3,
        });
        await expect(getVocabStats('user-b', book.id)).rejects.toBeInstanceOf(VocabNotFoundError);
    });
});
