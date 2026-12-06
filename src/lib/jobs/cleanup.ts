import "server-only";

import { prisma } from '@/lib/prisma';

const RETENTION_DAYS = 7;

export async function purgeAsyncJobs(userId?: string): Promise<number> {
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const result = await prisma.asyncJob.deleteMany({
        where: {
            ...(userId ? { userId } : {}),
            status: { in: ['succeeded', 'failed', 'canceled'] },
            OR: [{ finishedAt: { lt: cutoff } }, { finishedAt: null, updatedAt: { lt: cutoff } }],
        },
    });
    return result.count;
}
