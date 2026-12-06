import { describe, expect, it } from 'vitest';
import { getJobDefinition, listJobDefinitions, registerJob } from '@/lib/jobs/registry';
import { isAsyncJobStatus, toJobDetail, toJobSummary } from '@/lib/jobs/types';
import type { AsyncJob } from '@prisma/client';

const baseJob: AsyncJob = {
    id: 'job-1',
    userId: 'user-1',
    kind: 'test.echo',
    status: 'succeeded',
    payload: '{"value":1}',
    result: '{"ok":true}',
    entityType: null,
    entityId: null,
    link: null,
    progressDone: 1,
    progressTotal: 2,
    error: null,
    attempts: 0,
    maxAttempts: 3,
    clientRequestId: null,
    dedupeKey: null,
    runnerId: null,
    heartbeatAt: null,
    startedAt: null,
    finishedAt: new Date('2026-12-06T00:00:00Z'),
    readAt: null,
    createdAt: new Date('2026-12-06T00:00:00Z'),
    updatedAt: new Date('2026-12-06T00:00:00Z'),
};

describe('异步任务注册表与 DTO', () => {
    it('注册后可查询，未知类型返回 undefined', () => {
        registerJob({
            kind: 'test.echo',
            input: { safeParse: () => ({ success: true, data: {} }) } as never,
            run: async () => ({ result: null }),
        });
        expect(getJobDefinition('test.echo')?.kind).toBe('test.echo');
        expect(getJobDefinition('not.registered')).toBeUndefined();
        expect(listJobDefinitions().some((definition) => definition.kind === 'test.echo')).toBe(true);
    });

    it('状态校验拒绝未知值', () => {
        expect(isAsyncJobStatus('queued')).toBe(true);
        expect(isAsyncJobStatus('succeeded')).toBe(true);
        expect(isAsyncJobStatus('done')).toBe(false);
        expect(isAsyncJobStatus(null)).toBe(false);
    });

    it('摘要不包含 payload/result，详情解析 result', () => {
        const summary = toJobSummary(baseJob);
        expect(summary).not.toHaveProperty('result');
        expect(summary.progressTotal).toBe(2);
        expect(toJobDetail(baseJob).result).toEqual({ ok: true });
        expect(toJobDetail({ ...baseJob, result: 'not-json' }).result).toBeNull();
    });
});
