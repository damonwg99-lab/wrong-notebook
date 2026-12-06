import "server-only";

import type { VocabWord } from '@prisma/client';
import { getAppTimeZone } from '@/lib/config';
import { getDayRange } from '@/lib/date-time';
import { prisma } from '@/lib/prisma';
import { reviewVocabCard, toVocabCardState } from './scheduler';
import type { ReviewRating } from './scheduler';
import { VocabNotFoundError } from './errors';

const DUE_STATUSES = ['learning', 'review', 'relearning'];
const MAX_REVIEW_QUEUE = 500;

export interface DueQueue {
    newCount: number;
    dueCount: number;
    total: number;
    words: Array<VocabWord & { bookName: string }>;
}

export async function getDueQueue(
    userId: string,
    options: { bookId?: string; countOnly?: boolean } = {},
): Promise<DueQueue> {
    if (options.bookId) {
        const book = await prisma.vocabBook.findFirst({
            where: { id: options.bookId, userId },
            select: { id: true },
        });
        if (!book) throw new VocabNotFoundError('生词本不存在');
    }

    const books = await prisma.vocabBook.findMany({
        where: { userId, ...(options.bookId ? { id: options.bookId } : {}) },
        select: { id: true, newPerDay: true },
    });
    const now = new Date();
    const dayRange = getDayRange(now, getAppTimeZone());

    let newCount = 0;
    const newWords: Array<VocabWord & { book: { name: string } }> = [];
    for (const book of books) {
        const introducedToday = await prisma.vocabWord.count({
            where: {
                userId,
                bookId: book.id,
                reps: 1,
                lastReviewedAt: { gte: dayRange.start, lt: dayRange.end },
            },
        });
        const remaining = Math.max(0, book.newPerDay - introducedToday);
        const rows = await prisma.vocabWord.findMany({
            where: { userId, bookId: book.id, status: 'new' },
            include: options.countOnly ? undefined : { book: { select: { name: true } } },
            orderBy: { createdAt: 'asc' },
            take: remaining,
        });
        newCount += rows.length;
        if (!options.countOnly) newWords.push(...rows as typeof newWords);
    }

    const dueWhere = {
        userId,
        ...(options.bookId ? { bookId: options.bookId } : {}),
        status: { in: DUE_STATUSES },
        dueAt: { lt: dayRange.end },
    };
    const dueCount = await prisma.vocabWord.count({ where: dueWhere });
    if (options.countOnly) {
        return { newCount, dueCount, total: newCount + dueCount, words: [] };
    }

    const dueWords = await prisma.vocabWord.findMany({
        where: dueWhere,
        include: { book: { select: { name: true } } },
        orderBy: { dueAt: 'asc' },
        take: MAX_REVIEW_QUEUE,
    });
    const words = [...newWords, ...dueWords]
        .slice(0, MAX_REVIEW_QUEUE)
        .map(({ book, ...word }) => ({ ...word, bookName: book.name }));
    return { newCount, dueCount, total: newCount + dueCount, words };
}

export async function submitReview(
    userId: string,
    wordId: string,
    rating: ReviewRating,
): Promise<{ word: VocabWord; nextDueAt: Date }> {
    const word = await prisma.vocabWord.findFirst({
        where: { id: wordId, userId },
        include: { book: { select: { desiredRetention: true } } },
    });
    if (!word) throw new VocabNotFoundError('生词不存在');

    const now = new Date();
    const result = await reviewVocabCard({
        card: toVocabCardState(word),
        rating,
        desiredRetention: word.book.desiredRetention,
        now,
    });
    const mastered = result.card.stability >= 30 && result.card.reps >= 3;
    const status = mastered
        ? 'mastered'
        : result.card.state === 'learning' || result.card.state === 'relearning'
            ? 'learning'
            : 'review';
    const isLeech = result.card.lapses >= 4;

    const [updated] = await prisma.$transaction([
        prisma.vocabWord.update({
            where: { id: wordId },
            data: {
                status,
                isLeech,
                dueAt: result.card.due,
                stability: result.card.stability,
                difficulty: result.card.difficulty,
                elapsedDays: result.card.elapsedDays,
                scheduledDays: result.card.scheduledDays,
                reps: result.card.reps,
                lapses: result.card.lapses,
                lastReviewedAt: now,
                masteredAt: mastered ? now : null,
            },
        }),
        prisma.vocabReviewLog.create({
            data: {
                wordId,
                userId,
                rating: result.log.rating,
                reviewedAt: now,
                previousDueAt: result.log.previousDueAt,
                nextDueAt: result.log.nextDueAt,
                intervalDays: result.log.intervalDays,
                stability: result.log.stability,
                difficulty: result.log.difficulty,
                elapsedDays: result.log.elapsedDays,
                scheduledDays: result.log.scheduledDays,
                state: result.log.state,
            },
        }),
    ]);
    return { word: updated, nextDueAt: result.card.due };
}
