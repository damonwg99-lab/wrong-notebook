import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { internalError, notFound } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { retryJob } from '@/lib/jobs/runner';
import { toJobSummary } from '@/lib/jobs/types';

const logger = createLogger('api:job:retry');
type RouteContext = { params: Promise<{ id: string }> };

export const POST = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        const job = await retryJob(user.id, id);
        if (!job) return notFound('Job not found or not retryable');
        return NextResponse.json({ job: toJobSummary(job) }, { status: 202 });
    } catch (error) {
        logger.error({ error }, 'Error retrying async job');
        return internalError('Failed to retry async job');
    }
});
