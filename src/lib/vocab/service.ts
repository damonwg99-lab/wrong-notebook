import "server-only";

import type { Prisma, VocabBook, VocabWord } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getAppTimeZone } from '@/lib/config';
import { getDayRange } from '@/lib/date-time';
import { errorItemAccessSelect, resolveErrorItemRole } from '@/lib/notebook-access';
import { VocabConflictError, VocabNotFoundError, VocabValidationError } from './errors';

const DEFAULT_BOOK_NAME = '英语生词';
const DUE_STATUSES = ['learning', 'review', 'relearning'];

export interface VocabBookSummary extends VocabBook {
    wordCount: number;
    newCount: number;
    dueCount: number;
}

export async function ensureDefaultBook(userId: string): Promise<VocabBook> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { educationStage: true },
    });
    const stage = user?.educationStage || 'primary';
    return prisma.vocabBook.upsert({
        where: { userId_name: { userId, name: DEFAULT_BOOK_NAME } },
        update: {},
        create: { userId, name: DEFAULT_BOOK_NAME, stage },
    });
}

export async function listBooks(userId: string): Promise<VocabBookSummary[]> {
    await ensureDefaultBook(userId);
    const books = await prisma.vocabBook.findMany({
        where: { userId },
        include: { _count: { select: { words: true } } },
        orderBy: { createdAt: 'asc' },
    });
    const dayRange = getDayRange(new Date(), getAppTimeZone());
    const [newCounts, dueCounts] = await Promise.all([
        prisma.vocabWord.groupBy({
            by: ['bookId'],
            where: { userId, status: 'new' },
            _count: { _all: true },
        }),
        prisma.vocabWord.groupBy({
            by: ['bookId'],
            where: {
                userId,
                status: { in: DUE_STATUSES },
                dueAt: { lt: dayRange.end },
            },
            _count: { _all: true },
        }),
    ]);
    const newByBook = new Map(newCounts.map((row) => [row.bookId, row._count._all]));
    const dueByBook = new Map(dueCounts.map((row) => [row.bookId, row._count._all]));
    return books.map(({ _count, ...book }) => ({
        ...book,
        wordCount: _count.words,
        newCount: newByBook.get(book.id) ?? 0,
        dueCount: dueByBook.get(book.id) ?? 0,
    }));
}

export async function createBook(
    userId: string,
    input: {
        name: string;
        stage?: string;
        subjectKey?: string;
        gradeSemester?: string | null;
        newPerDay?: number;
        desiredRetention?: number;
    },
): Promise<VocabBook> {
    const existing = await prisma.vocabBook.findFirst({
        where: { userId, name: input.name },
        select: { id: true },
    });
    if (existing) throw new VocabConflictError('生词本名称已存在');
    return prisma.vocabBook.create({
        data: {
            userId,
            name: input.name,
            stage: input.stage || 'primary',
            subjectKey: input.subjectKey || 'english',
            gradeSemester: input.gradeSemester ?? null,
            newPerDay: input.newPerDay ?? 15,
            desiredRetention: input.desiredRetention ?? 0.9,
        },
    });
}

async function findOwnedBook(userId: string, bookId: string): Promise<VocabBook> {
    const book = await prisma.vocabBook.findFirst({ where: { id: bookId, userId } });
    if (!book) throw new VocabNotFoundError('生词本不存在');
    return book;
}

export async function updateBook(
    userId: string,
    bookId: string,
    input: {
        name?: string;
        stage?: string;
        subjectKey?: string;
        gradeSemester?: string | null;
        newPerDay?: number;
        desiredRetention?: number;
    },
): Promise<VocabBook> {
    await findOwnedBook(userId, bookId);
    if (input.name !== undefined) {
        const duplicate = await prisma.vocabBook.findFirst({
            where: { userId, name: input.name, NOT: { id: bookId } },
            select: { id: true },
        });
        if (duplicate) throw new VocabConflictError('生词本名称已存在');
    }
    return prisma.vocabBook.update({ where: { id: bookId }, data: input });
}

export async function deleteBook(userId: string, bookId: string): Promise<void> {
    await findOwnedBook(userId, bookId);
    await prisma.vocabBook.delete({ where: { id: bookId } });
}

export interface VocabWordList {
    items: VocabWord[];
    total: number;
    page: number;
    pageSize: number;
}

export async function listWords(
    userId: string,
    input: { bookId?: string; status?: string; q?: string; page: number; pageSize: number },
): Promise<VocabWordList> {
    if (input.bookId) await findOwnedBook(userId, input.bookId);
    const where: Prisma.VocabWordWhereInput = {
        userId,
        ...(input.bookId ? { bookId: input.bookId } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.q ? {
            OR: [
                { lemma: { contains: input.q } },
                { surface: { contains: input.q } },
                { meaningZh: { contains: input.q } },
            ],
        } : {}),
    };
    const [items, total] = await Promise.all([
        prisma.vocabWord.findMany({
            where,
            include: { tags: { select: { id: true, name: true, subject: true } } },
            orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
            skip: (input.page - 1) * input.pageSize,
            take: input.pageSize,
        }),
        prisma.vocabWord.count({ where }),
    ]);
    return { items, total, page: input.page, pageSize: input.pageSize };
}

export async function validateTags(userId: string, tagIds: string[] | undefined): Promise<string[]> {
    if (!tagIds?.length) return [];
    const unique = [...new Set(tagIds)];
    const rows = await prisma.knowledgeTag.findMany({
        where: { id: { in: unique }, OR: [{ isSystem: true }, { userId }] },
        select: { id: true },
    });
    if (rows.length !== unique.length) throw new VocabValidationError('包含不可用的知识点标签');
    return unique;
}

async function validateSourceErrorItem(userId: string, errorItemId: string | null | undefined): Promise<void> {
    if (!errorItemId) return;
    const item = await prisma.errorItem.findUnique({
        where: { id: errorItemId },
        select: errorItemAccessSelect(userId),
    });
    if (!item || !resolveErrorItemRole(userId, item)) throw new VocabNotFoundError('来源错题不存在');
}

export async function createWord(
    userId: string,
    input: {
        bookId: string;
        lemma: string;
        surface: string;
        phonetic?: string | null;
        pos?: string | null;
        meaningZh: string;
        meaningEn?: string | null;
        exampleEn?: string | null;
        exampleZh?: string | null;
        sourceErrorItemId?: string | null;
        sourceText?: string | null;
        tagIds?: string[];
    },
): Promise<VocabWord> {
    await findOwnedBook(userId, input.bookId);
    await validateSourceErrorItem(userId, input.sourceErrorItemId);
    const tagIds = await validateTags(userId, input.tagIds);
    const existing = await prisma.vocabWord.findUnique({
        where: { bookId_lemma: { bookId: input.bookId, lemma: input.lemma } },
        select: { id: true },
    });
    if (existing) throw new VocabConflictError('该单词已在生词本中');
    return prisma.vocabWord.create({
        data: {
            bookId: input.bookId,
            userId,
            lemma: input.lemma,
            surface: input.surface,
            phonetic: input.phonetic ?? null,
            pos: input.pos ?? null,
            meaningZh: input.meaningZh,
            meaningEn: input.meaningEn ?? null,
            exampleEn: input.exampleEn ?? null,
            exampleZh: input.exampleZh ?? null,
            sourceErrorItemId: input.sourceErrorItemId ?? null,
            sourceText: input.sourceText ?? null,
            status: 'new',
            dueAt: new Date(),
            ...(tagIds.length ? { tags: { connect: tagIds.map((id) => ({ id })) } } : {}),
        },
        include: { tags: { select: { id: true, name: true, subject: true } } },
    });
}

export async function updateWord(
    userId: string,
    wordId: string,
    input: {
        phonetic?: string | null;
        pos?: string | null;
        meaningZh?: string;
        meaningEn?: string | null;
        exampleEn?: string | null;
        exampleZh?: string | null;
        status?: string;
    },
): Promise<VocabWord> {
    const word = await prisma.vocabWord.findFirst({ where: { id: wordId, userId } });
    if (!word) throw new VocabNotFoundError('生词不存在');
    const status = input.status;
    return prisma.vocabWord.update({
        where: { id: wordId },
        data: {
            ...input,
            ...(status === 'mastered' ? { masteredAt: new Date() } : {}),
            ...(status === 'new' ? { masteredAt: null } : {}),
        },
        include: { tags: { select: { id: true, name: true, subject: true } } },
    });
}

export async function deleteWord(userId: string, wordId: string): Promise<void> {
    const word = await prisma.vocabWord.findFirst({ where: { id: wordId, userId }, select: { id: true } });
    if (!word) throw new VocabNotFoundError('生词不存在');
    await prisma.vocabWord.delete({ where: { id: wordId } });
}
