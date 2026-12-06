import "server-only";

import type { BackupExtension, BackupImportContext } from '@/lib/backup-extensions';
import { prisma } from '@/lib/prisma';

interface WordTag {
    id: string;
    name: string;
    subject: string;
}

interface VocabWordExport {
    id: string;
    bookId: string;
    userId: string;
    lemma: string;
    surface: string;
    phonetic: string | null;
    pos: string | null;
    meaningZh: string;
    meaningEn: string | null;
    exampleEn: string | null;
    exampleZh: string | null;
    sourceErrorItemId: string | null;
    sourceText: string | null;
    status: string;
    isLeech: boolean;
    encounterCount: number;
    dueAt: Date | string | null;
    stability: number | null;
    difficulty: number | null;
    elapsedDays: number;
    scheduledDays: number;
    reps: number;
    lapses: number;
    lastReviewedAt: Date | string | null;
    masteredAt: Date | string | null;
    createdAt: Date | string;
    updatedAt: Date | string;
    tagIds: string[];
    tagNames: string[];
}

interface VocabExportData {
    books: Array<Record<string, unknown> & { id: string; userId: string }>;
    words: VocabWordExport[];
    reviews: Array<Record<string, unknown> & { id: string; wordId: string; userId: string }>;
    knownWords: Array<Record<string, unknown> & { id: string; userId: string; lemma: string }>;
}

function userFilter(userIds: string[] | null): { userId?: { in: string[] } } {
    return userIds ? { userId: { in: userIds } } : {};
}

function toDate(value: unknown): Date | null {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? null : date;
}

function mapUser(ctx: BackupImportContext, oldUserId: string): string | undefined {
    return ctx.userIdMap(oldUserId);
}

async function resolveTags(ctx: BackupImportContext, userId: string, tagIds: string[], tagNames: string[]): Promise<string[]> {
    const mapped = tagIds.map((id) => ctx.tagIdMap.get(id)).filter((id): id is string => Boolean(id));
    if (mapped.length === tagIds.length || tagNames.length === 0) return [...new Set(mapped)];
    const rows = await ctx.tx.knowledgeTag.findMany({
        where: { name: { in: tagNames }, OR: [{ isSystem: true }, { userId }] },
        select: { id: true },
    });
    return [...new Set([...mapped, ...rows.map((row) => row.id)])];
}

export const vocabBackupExtension: BackupExtension = {
    key: 'vocab',
    version: 1,
    async export(ctx) {
        const filter = userFilter(ctx.userIds);
        const [books, words, reviews, knownWords] = await Promise.all([
            prisma.vocabBook.findMany({ where: filter, orderBy: { createdAt: 'asc' } }),
            prisma.vocabWord.findMany({
                where: filter,
                include: { tags: { select: { id: true, name: true, subject: true } } },
                orderBy: { createdAt: 'asc' },
            }),
            prisma.vocabReviewLog.findMany({ where: filter, orderBy: { reviewedAt: 'asc' } }),
            prisma.knownWord.findMany({ where: filter, orderBy: { createdAt: 'asc' } }),
        ]);
        return {
            books,
            words: words.map(({ tags, ...word }) => ({
                ...word,
                tagIds: (tags as WordTag[]).map((tag) => tag.id),
                tagNames: (tags as WordTag[]).map((tag) => tag.name),
            })),
            reviews,
            knownWords,
        } satisfies VocabExportData;
    },
    async import(ctx, payload) {
        const data = payload.data as VocabExportData;
        if (!data || !Array.isArray(data.books)) return 0;
        const bookIdMap = new Map<string, string>();
        let count = 0;

        for (const old of data.books) {
            const userId = mapUser(ctx, old.userId);
            if (!userId) continue;
            const name = String(old.name ?? '英语生词');
            const existing = await ctx.tx.vocabBook.findFirst({
                where: { userId, name },
                select: { id: true },
            });
            if (existing) {
                bookIdMap.set(old.id, existing.id);
                continue;
            }
            const book = await ctx.tx.vocabBook.create({
                data: {
                    userId,
                    name,
                    stage: String(old.stage ?? 'primary'),
                    subjectKey: String(old.subjectKey ?? 'english'),
                    gradeSemester: old.gradeSemester == null ? null : String(old.gradeSemester),
                    newPerDay: Number(old.newPerDay ?? 15),
                    desiredRetention: Number(old.desiredRetention ?? 0.9),
                },
            });
            bookIdMap.set(old.id, book.id);
            count += 1;
        }

        const wordIdMap = new Map<string, string>();
        for (const old of data.words ?? []) {
            const userId = mapUser(ctx, old.userId);
            const bookId = bookIdMap.get(old.bookId);
            if (!userId || !bookId) continue;
            const tagIds = await resolveTags(ctx, userId, old.tagIds ?? [], old.tagNames ?? []);
            const sourceErrorItemId = old.sourceErrorItemId
                ? ctx.errorItemIdMap.get(old.sourceErrorItemId) ?? null
                : null;
            const existingWord = await ctx.tx.vocabWord.findUnique({
                where: { bookId_lemma: { bookId, lemma: old.lemma } },
                select: { id: true },
            });
            if (existingWord) {
                wordIdMap.set(old.id, existingWord.id);
                continue;
            }
            const word = await ctx.tx.vocabWord.create({
                data: {
                    bookId,
                    userId,
                    lemma: old.lemma,
                    surface: old.surface,
                    phonetic: old.phonetic,
                    pos: old.pos,
                    meaningZh: old.meaningZh,
                    meaningEn: old.meaningEn,
                    exampleEn: old.exampleEn,
                    exampleZh: old.exampleZh,
                    sourceErrorItemId,
                    sourceText: old.sourceText,
                    status: old.status ?? 'new',
                    isLeech: old.isLeech ?? false,
                    encounterCount: old.encounterCount ?? 1,
                    dueAt: toDate(old.dueAt),
                    stability: old.stability,
                    difficulty: old.difficulty,
                    elapsedDays: old.elapsedDays ?? 0,
                    scheduledDays: old.scheduledDays ?? 0,
                    reps: old.reps ?? 0,
                    lapses: old.lapses ?? 0,
                    lastReviewedAt: toDate(old.lastReviewedAt),
                    masteredAt: toDate(old.masteredAt),
                    ...(tagIds.length ? { tags: { connect: tagIds.map((id) => ({ id })) } } : {}),
                },
            });
            wordIdMap.set(old.id, word.id);
            count += 1;
        }

        for (const old of data.reviews ?? []) {
            const userId = mapUser(ctx, old.userId);
            const wordId = wordIdMap.get(old.wordId);
            if (!userId || !wordId) continue;
            await ctx.tx.vocabReviewLog.create({
                data: {
                    wordId,
                    userId,
                    rating: String(old.rating ?? 'good'),
                    reviewedAt: toDate(old.reviewedAt) ?? new Date(),
                    previousDueAt: toDate(old.previousDueAt),
                    nextDueAt: toDate(old.nextDueAt),
                    intervalDays: old.intervalDays == null ? null : Number(old.intervalDays),
                    stability: old.stability == null ? null : Number(old.stability),
                    difficulty: old.difficulty == null ? null : Number(old.difficulty),
                    elapsedDays: old.elapsedDays == null ? null : Number(old.elapsedDays),
                    scheduledDays: old.scheduledDays == null ? null : Number(old.scheduledDays),
                    state: old.state == null ? null : String(old.state),
                },
            });
            count += 1;
        }

        for (const old of data.knownWords ?? []) {
            const userId = mapUser(ctx, old.userId);
            if (!userId) continue;
            const exists = await ctx.tx.knownWord.findUnique({
                where: { userId_lemma: { userId, lemma: old.lemma } },
                select: { id: true },
            });
            if (exists) continue;
            await ctx.tx.knownWord.create({ data: { userId, lemma: old.lemma } });
            count += 1;
        }
        return count;
    },
};

export type { VocabExportData };
