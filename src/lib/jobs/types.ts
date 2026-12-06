import type { AsyncJob, User } from '@prisma/client';
import type { z } from 'zod';
import type { AiUsageKind } from '@/lib/ai-quota';

export const ASYNC_JOB_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'canceled'] as const;
export type AsyncJobStatus = (typeof ASYNC_JOB_STATUSES)[number];

export interface AsyncJobSummary {
    id: string;
    kind: string;
    status: AsyncJobStatus;
    progressDone: number;
    progressTotal: number | null;
    error: string | null;
    attempts: number;
    maxAttempts: number;
    entityType: string | null;
    entityId: string | null;
    link: string | null;
    readAt: Date | null;
    createdAt: Date;
    finishedAt: Date | null;
}

export interface AsyncJobDetail extends AsyncJobSummary {
    result: unknown;
}

export interface JobRunContext {
    job: AsyncJob;
    user: User;
}

export interface JobRunOutcome {
    /** 默认 succeeded；OCR 失败但仍保存了图片时可以返回 failed + entity */
    status?: 'succeeded' | 'failed';
    result: unknown;
    error?: string;
    entityType?: string;
    entityId?: string;
    link?: string;
}

export interface JobDefinition {
    kind: string;
    input: z.ZodType<unknown>;
    quotaKind?: AiUsageKind;
    /** 创建任务前执行：持久化图片、校验归属；返回值写入 payload */
    prepare?: (user: User, input: unknown, sessionUserId: string) => Promise<unknown>;
    run: (payload: unknown, ctx: JobRunContext) => Promise<JobRunOutcome>;
}

export function isAsyncJobStatus(value: unknown): value is AsyncJobStatus {
    return typeof value === 'string' && (ASYNC_JOB_STATUSES as readonly string[]).includes(value);
}

export function toJobSummary(job: AsyncJob): AsyncJobSummary {
    return {
        id: job.id,
        kind: job.kind,
        status: (isAsyncJobStatus(job.status) ? job.status : 'failed') as AsyncJobStatus,
        progressDone: job.progressDone,
        progressTotal: job.progressTotal,
        error: job.error,
        attempts: job.attempts,
        maxAttempts: job.maxAttempts,
        entityType: job.entityType,
        entityId: job.entityId,
        link: job.link,
        readAt: job.readAt,
        createdAt: job.createdAt,
        finishedAt: job.finishedAt,
    };
}

export function toJobDetail(job: AsyncJob): AsyncJobDetail {
    let result: unknown = null;
    if (job.result) {
        try {
            result = JSON.parse(job.result) as unknown;
        } catch {
            result = null;
        }
    }
    return { ...toJobSummary(job), result };
}
