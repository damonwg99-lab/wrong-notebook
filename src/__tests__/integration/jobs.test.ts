// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import type { User } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const mocks = vi.hoisted(() => ({ database: undefined as PrismaClient | undefined }));
vi.mock('@/lib/prisma', () => ({ get prisma() { return mocks.database; } }));
vi.mock('next/server', () => ({ after: () => undefined }));

import { purgeAsyncJobs } from '@/lib/jobs/cleanup';
import { createJob } from '@/lib/jobs/create';
import { registerJob } from '@/lib/jobs/registry';
import { cancelJob, markJobRead, markStaleJobs, retryJob, runJob } from '@/lib/jobs/runner';

let database: PrismaClient;
let directory: string;
let user: User;
let otherUser: User;

beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-jobs-'));
    const url = `file:${join(directory, 'test.db')}`;
    execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
        env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe',
    });
    database = new PrismaClient({ datasources: { db: { url } } });
    mocks.database = database;

    registerJob({
        kind: 'test.echo',
        input: z.object({ value: z.string() }),
        async run(payload) {
            const data = payload as { value: string };
            return { result: { echoed: data.value }, entityType: 'note', entityId: 'note-1', link: '/notes/note-1' };
        },
    });
    registerJob({
        kind: 'test.fail',
        input: z.object({}),
        async run() {
            throw new Error('boom');
        },
    });
}, 120000);

beforeEach(async () => {
    await database.asyncJob.deleteMany();
    await database.user.deleteMany();
    user = await database.user.create({ data: { id: 'job-user', email: 'job@example.com', password: 'x', name: '任务用户' } });
    otherUser = await database.user.create({ data: { id: 'job-other', email: 'other@example.com', password: 'x', name: '其他用户' } });
});

afterAll(async () => {
    await database?.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
});

describe('AsyncJob 执行与生命周期', () => {
    it('创建后排队，执行成功写入结果与跳转信息', async () => {
        const job = await createJob(user, user.id, { kind: 'test.echo', input: { value: 'hello' } });
        expect(job.status).toBe('queued');

        await runJob(job.id);
        const stored = await database.asyncJob.findUniqueOrThrow({ where: { id: job.id } });
        expect(stored.status).toBe('succeeded');
        expect(JSON.parse(stored.result ?? '{}')).toEqual({ echoed: 'hello' });
        expect(stored.link).toBe('/notes/note-1');
        expect(stored.finishedAt).not.toBeNull();
    });

    it('执行抛错时标记失败并记录错误', async () => {
        const job = await createJob(user, user.id, { kind: 'test.fail', input: {} });
        await runJob(job.id);
        const stored = await database.asyncJob.findUniqueOrThrow({ where: { id: job.id } });
        expect(stored.status).toBe('failed');
        expect(stored.error).toContain('boom');
        expect(stored.attempts).toBe(1);
    });

    it('clientRequestId 幂等，重复提交返回同一任务', async () => {
        const first = await createJob(user, user.id, { kind: 'test.echo', input: { value: 'a' }, clientRequestId: 'req-1' });
        const second = await createJob(user, user.id, { kind: 'test.echo', input: { value: 'a' }, clientRequestId: 'req-1' });
        expect(second.id).toBe(first.id);
        expect(await database.asyncJob.count()).toBe(1);
    });

    it('重试只允许失败/取消的任务，并重置状态', async () => {
        const job = await createJob(user, user.id, { kind: 'test.fail', input: {} });
        await runJob(job.id);
        const retried = await retryJob(user.id, job.id);
        expect(retried?.status).toBe('queued');
        expect(retried?.attempts).toBe(1);
        expect(await retryJob(otherUser.id, job.id)).toBeNull();

        await database.asyncJob.update({ where: { id: job.id }, data: { status: 'failed', attempts: 3 } });
        expect(await retryJob(user.id, job.id)).toBeNull();
    });

    it('取消运行中任务、标记已读，跨用户不可操作', async () => {
        const job = await createJob(user, user.id, { kind: 'test.echo', input: { value: 'x' } });
        await database.asyncJob.update({ where: { id: job.id }, data: { status: 'running' } });
        expect(await cancelJob(otherUser.id, job.id)).toBe(false);
        expect(await cancelJob(user.id, job.id)).toBe(true);
        const stored = await database.asyncJob.findUniqueOrThrow({ where: { id: job.id } });
        expect(stored.status).toBe('canceled');

        await markJobRead(user.id, job.id);
        expect((await database.asyncJob.findUniqueOrThrow({ where: { id: job.id } })).readAt).not.toBeNull();
        expect(await markJobRead(otherUser.id, job.id)).toBe(false);
    });

    it('心跳过期标记为中断失败，过期任务可清理', async () => {
        const job = await createJob(user, user.id, { kind: 'test.echo', input: { value: 'stale' } });
        await database.asyncJob.update({
            where: { id: job.id },
            data: { status: 'running', heartbeatAt: new Date(Date.now() - 10 * 60 * 1000) },
        });
        await markStaleJobs(user.id);
        const stored = await database.asyncJob.findUniqueOrThrow({ where: { id: job.id } });
        expect(stored.status).toBe('failed');
        expect(stored.error).toBe('JOB_INTERRUPTED');

        await database.asyncJob.update({
            where: { id: job.id },
            data: { finishedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
        });
        expect(await purgeAsyncJobs(user.id)).toBe(1);
    });
});
