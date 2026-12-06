import "server-only";

import { after } from 'next/server';
import type { AsyncJob, User } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { consumeAiQuota } from '@/lib/ai-quota';
import { createLogger } from '@/lib/logger';
import { getJobDefinition } from './registry';
import './definitions';
import { runJob } from './runner';
import { AsyncJobQuotaError, AsyncJobValidationError } from './errors';

export { AsyncJobQuotaError, AsyncJobValidationError } from './errors';

const logger = createLogger('async-jobs:create');
const MAX_PAYLOAD_BYTES = 16 * 1024 * 1024;

export interface CreateJobInput {
    kind: string;
    input: unknown;
    clientRequestId?: string | null;
}

function schedule(job: AsyncJob): void {
    try {
        after(() => runJob(job.id));
    } catch {
        void runJob(job.id);
    }
}

export async function createJob(user: User, sessionUserId: string, raw: CreateJobInput): Promise<AsyncJob> {
    const definition = getJobDefinition(raw.kind);
    if (!definition) throw new AsyncJobValidationError(`未知任务类型: ${raw.kind}`);

    const parsed = definition.input.safeParse(raw.input);
    if (!parsed.success) throw new AsyncJobValidationError(parsed.error.issues.map((issue) => issue.message).join('; '));

    if (raw.clientRequestId) {
        const existing = await prisma.asyncJob.findFirst({
            where: { userId: user.id, clientRequestId: raw.clientRequestId },
        });
        if (existing) return existing;
    }

    if (definition.quotaKind) {
        const rejection = await consumeAiQuota(user, definition.quotaKind);
        if (rejection) throw new AsyncJobQuotaError(rejection);
    }

    const payload = definition.prepare
        ? await definition.prepare(user, parsed.data, sessionUserId)
        : parsed.data;
    const serialized = JSON.stringify(payload ?? {});
    if (Buffer.byteLength(serialized, 'utf8') > MAX_PAYLOAD_BYTES) {
        throw new AsyncJobValidationError('任务输入过大');
    }

    const job = await prisma.asyncJob.create({
        data: {
            userId: user.id,
            kind: raw.kind,
            status: 'queued',
            payload: serialized,
            clientRequestId: raw.clientRequestId || null,
        },
    });
    logger.info({ jobId: job.id, kind: job.kind, userId: user.id }, 'Async job created');
    schedule(job);
    return job;
}
