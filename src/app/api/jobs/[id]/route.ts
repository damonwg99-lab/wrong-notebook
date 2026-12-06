import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { internalError, notFound } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { cancelJob, markStaleJobs } from '@/lib/jobs/runner';
import { toJobDetail } from '@/lib/jobs/types';

const logger = createLogger('api:job');
type RouteContext = { params: Promise<{ id: string }> };

export const GET = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        await markStaleJobs(user.id);
        const job = await prisma.asyncJob.findFirst({ where: { id, userId: user.id } });
        if (!job) return notFound('Job not found');
        return NextResponse.json({ job: toJobDetail(job) });
    } catch (error) {
        logger.error({ error }, 'Error reading async job');
        return internalError('Failed to read async job');
    }
});

export const DELETE = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        const cancelled = await cancelJob(user.id, id);
        if (cancelled) return NextResponse.json({ ok: true, canceled: true });
        const deleted = await prisma.asyncJob.deleteMany({ where: { id, userId: user.id } });
        if (deleted.count === 0) return notFound('Job not found');
        return NextResponse.json({ ok: true, deleted: true });
    } catch (error) {
        logger.error({ error }, 'Error deleting async job');
        return internalError('Failed to delete async job');
    }
});
