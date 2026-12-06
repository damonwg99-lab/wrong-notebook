import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { AsyncJobQuotaError, AsyncJobValidationError, createJob } from '@/lib/jobs/create';
import { purgeAsyncJobs } from '@/lib/jobs/cleanup';
import { markStaleJobs } from '@/lib/jobs/runner';
import { listJobDefinitions } from '@/lib/jobs/registry';
import { toJobSummary } from '@/lib/jobs/types';
import type { AsyncJobStatus } from '@/lib/jobs/types';
import '@/lib/jobs/definitions';

const logger = createLogger('api:jobs');
const MAX_JOBS = 50;

export const GET = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        await markStaleJobs(user.id);
        await purgeAsyncJobs(user.id);
        const url = new URL(req.url);
        const kind = url.searchParams.get('kind')?.trim();
        const status = url.searchParams.get('status')?.trim();
        const limit = Math.min(Number.parseInt(url.searchParams.get('limit') ?? '20', 10) || 20, MAX_JOBS);
        const jobs = await prisma.asyncJob.findMany({
            where: {
                userId: user.id,
                ...(kind ? { kind } : {}),
                ...(status ? { status } : {}),
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
        });
        return NextResponse.json({ items: jobs.map(toJobSummary) });
    } catch (error) {
        logger.error({ error }, 'Error listing async jobs');
        return internalError('Failed to list async jobs');
    }
});

export const POST = withUser(async (req: Request, { user, session }: AuthenticatedContext) => {
    try {
        const body = await req.json().catch(() => null) as { kind?: unknown; input?: unknown; clientRequestId?: unknown } | null;
        if (!body || typeof body.kind !== 'string' || body.kind.length === 0) return badRequest('INVALID_JOB');
        const job = await createJob(user, session.user.id ?? user.id, {
            kind: body.kind,
            input: body.input,
            clientRequestId: typeof body.clientRequestId === 'string' ? body.clientRequestId : undefined,
        });
        return NextResponse.json({ job: toJobSummary(job) }, { status: 202 });
    } catch (error) {
        if (error instanceof AsyncJobQuotaError) return error.response;
        if (error instanceof AsyncJobValidationError) return badRequest(error.message);
        logger.error({ error }, 'Error creating async job');
        return internalError('Failed to create async job');
    }
});

/** 供调试/管理端查看已注册任务类型 */
export const OPTIONS = withUser(async () => NextResponse.json({
    kinds: listJobDefinitions().map((definition) => definition.kind),
    statuses: ['queued', 'running', 'succeeded', 'failed', 'canceled'] satisfies AsyncJobStatus[],
}));
