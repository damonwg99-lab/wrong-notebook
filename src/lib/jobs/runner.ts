import "server-only";

import type { AsyncJob } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getErrorMessage } from '@/lib/error-message';
import { createLogger } from '@/lib/logger';
import { getJobDefinition } from './registry';
import './definitions';
import type { JobRunOutcome } from './types';

const logger = createLogger('async-jobs:runner');
const HEARTBEAT_MS = 15_000;
const STALE_MS = 90_000;
const MAX_RESULT_BYTES = 256 * 1024;

function bootId(): string {
    const runtime = globalThis as typeof globalThis & { __asyncJobBootId?: string };
    return runtime.__asyncJobBootId ??= Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function serializeResult(result: unknown): string | null {
    if (result == null) return null;
    const text = JSON.stringify(result);
    if (Buffer.byteLength(text, 'utf8') > MAX_RESULT_BYTES) {
        return JSON.stringify({ truncated: true });
    }
    return text;
}

async function finish(
    id: string,
    status: 'succeeded' | 'failed',
    data: {
        result?: unknown;
        error?: string;
        entityType?: string;
        entityId?: string;
        link?: string;
    },
): Promise<void> {
    await prisma.asyncJob.updateMany({
        where: { id, status: { in: ['running', 'queued'] } },
        data: {
            status,
            result: serializeResult(data.result),
            error: data.error ?? null,
            entityType: data.entityType ?? null,
            entityId: data.entityId ?? null,
            link: data.link ?? null,
            finishedAt: new Date(),
            heartbeatAt: new Date(),
        },
    });
}

export async function runJob(id: string): Promise<void> {
    const job = await prisma.asyncJob.findUnique({ where: { id }, include: { user: true } });
    if (!job || job.status !== 'queued') return;
    const claimed = await prisma.asyncJob.updateMany({
        where: { id, status: 'queued' },
        data: { status: 'running', runnerId: bootId(), startedAt: new Date(), heartbeatAt: new Date() },
    });
    if (claimed.count === 0) return;

    const heartbeat = setInterval(() => {
        void prisma.asyncJob.updateMany({
            where: { id, status: 'running' },
            data: { heartbeatAt: new Date() },
        }).catch((error: unknown) => logger.warn({ error, id }, 'Failed to update async job heartbeat'));
    }, HEARTBEAT_MS);

    try {
        const definition = getJobDefinition(job.kind);
        if (!definition) throw new Error(`UNKNOWN_JOB_KIND:${job.kind}`);
        const payload = job.payload ? JSON.parse(job.payload) as unknown : {};
        const outcome: JobRunOutcome = await definition.run(payload, { job, user: job.user });
        await finish(id, outcome.status === 'failed' ? 'failed' : 'succeeded', {
            result: outcome.result,
            error: outcome.error,
            entityType: outcome.entityType,
            entityId: outcome.entityId,
            link: outcome.link,
        });
        logger.info({ id, kind: job.kind, status: outcome.status ?? 'succeeded' }, 'Async job finished');
    } catch (error) {
        const message = getErrorMessage(error);
        await prisma.asyncJob.updateMany({
            where: { id, status: 'running' },
            data: {
                status: 'failed',
                attempts: { increment: 1 },
                error: message,
                finishedAt: new Date(),
                heartbeatAt: new Date(),
            },
        });
        logger.error({ error, id, kind: job.kind }, 'Async job failed');
    } finally {
        clearInterval(heartbeat);
    }
}

/** 服务重启或进程中断后，把心跳过期的 running 任务标为失败。 */
export async function markStaleJobs(userId?: string): Promise<void> {
    const cutoff = new Date(Date.now() - STALE_MS);
    await prisma.asyncJob.updateMany({
        where: {
            ...(userId ? { userId } : {}),
            status: 'running',
            OR: [{ heartbeatAt: { lt: cutoff } }, { heartbeatAt: null }],
        },
        data: { status: 'failed', error: 'JOB_INTERRUPTED', finishedAt: new Date() },
    });
}

export async function retryJob(userId: string, id: string): Promise<AsyncJob | null> {
    const job = await prisma.asyncJob.findFirst({ where: { id, userId } });
    if (!job || !['failed', 'canceled'].includes(job.status)) return null;
    if (job.attempts >= job.maxAttempts) return null;
    const updated = await prisma.asyncJob.update({
        where: { id },
        data: { status: 'queued', error: null, finishedAt: null, startedAt: null, heartbeatAt: null },
    });
    try {
        const { after } = await import('next/server');
        after(() => runJob(id));
    } catch {
        void runJob(id);
    }
    return updated;
}

export async function cancelJob(userId: string, id: string): Promise<boolean> {
    const result = await prisma.asyncJob.updateMany({
        where: { id, userId, status: 'running' },
        data: { status: 'canceled', finishedAt: new Date() },
    });
    return result.count > 0;
}

export async function markJobRead(userId: string, id: string): Promise<boolean> {
    const result = await prisma.asyncJob.updateMany({
        where: { id, userId, readAt: null },
        data: { readAt: new Date() },
    });
    return result.count > 0;
}
