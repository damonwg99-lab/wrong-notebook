import "server-only";

import { endOfDay, format, startOfToday, subDays } from 'date-fns';
import { prisma } from '@/lib/prisma';
import { VocabNotFoundError } from './errors';

const DUE_STATUSES = ['learning', 'review', 'relearning'];

export interface VocabStats {
    total: number;
    new: number;
    learning: number;
    review: number;
    mastered: number;
    leech: number;
    dueToday: number;
    reviewedToday: number;
    streak: number;
}

export async function getVocabStats(userId: string, bookId?: string): Promise<VocabStats> {
    if (bookId) {
        const book = await prisma.vocabBook.findFirst({ where: { id: bookId, userId }, select: { id: true } });
        if (!book) throw new VocabNotFoundError('生词本不存在');
    }
    const base = { userId, ...(bookId ? { bookId } : {}) };
    const today = startOfToday();
    const [groups, leech, dueToday, reviewedToday, reviewDays] = await Promise.all([
        prisma.vocabWord.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
        prisma.vocabWord.count({ where: { ...base, isLeech: true } }),
        prisma.vocabWord.count({
            where: { ...base, status: { in: DUE_STATUSES }, dueAt: { lte: endOfDay(new Date()) } },
        }),
        prisma.vocabReviewLog.count({
            where: { userId, reviewedAt: { gte: today }, ...(bookId ? { word: { bookId } } : {}) },
        }),
        prisma.vocabReviewLog.findMany({
            where: {
                userId,
                reviewedAt: { gte: subDays(today, 60) },
                ...(bookId ? { word: { bookId } } : {}),
            },
            select: { reviewedAt: true },
        }),
    ]);
    const byStatus = new Map(groups.map((row) => [row.status, row._count._all]));
    const days = new Set(reviewDays.map((row) => format(row.reviewedAt, 'yyyy-MM-dd')));
    let cursor = today;
    if (!days.has(format(cursor, 'yyyy-MM-dd'))) cursor = subDays(cursor, 1);
    let streak = 0;
    while (days.has(format(cursor, 'yyyy-MM-dd'))) {
        streak += 1;
        cursor = subDays(cursor, 1);
    }

    return {
        total: groups.reduce((sum, row) => sum + row._count._all, 0),
        new: byStatus.get('new') ?? 0,
        learning: byStatus.get('learning') ?? 0,
        review: byStatus.get('review') ?? 0,
        mastered: byStatus.get('mastered') ?? 0,
        leech,
        dueToday,
        reviewedToday,
        streak,
    };
}
