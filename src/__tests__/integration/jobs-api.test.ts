// @vitest-environment node
/**
 * /api/jobs：任务创建、用户隔离、配额拦截与状态流转。
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const mocks = vi.hoisted(() => ({
    prisma: undefined as PrismaClient | undefined,
    quotaRejection: null as Response | null,
    afterCallbacks: [] as Array<() => unknown>,
    session: {
        user: { id: 'job-user', email: 'job@example.com', role: 'user' },
        expires: '2099-01-01',
    } as { user: { id: string; email: string; role: string }; expires: string },
}));

vi.mock('@/lib/prisma', () => ({ get prisma() { return mocks.prisma; } }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => mocks.session) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/ai', () => ({ getAIService: vi.fn() }));
vi.mock('@/lib/ai-quota', () => ({ consumeAiQuota: vi.fn(async () => mocks.quotaRejection) }));
vi.mock('@/lib/logger', () => ({ createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));
vi.mock('next/server', async (importOriginal) => ({
    ...(await importOriginal<typeof import('next/server')>()),
    after: (callback: () => unknown) => { mocks.afterCallbacks.push(callback); },
}));

import { GET as LIST, POST as CREATE } from '@/app/api/jobs/route';
import { DELETE as REMOVE, GET as GET_ONE } from '@/app/api/jobs/[id]/route';
import { POST as RETRY } from '@/app/api/jobs/[id]/retry/route';
import { POST as READ } from '@/app/api/jobs/[id]/read/route';
import { registerJob } from '@/lib/jobs/registry';

let database: PrismaClient;
let directory: string;

beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-jobs-api-'));
    const url = `file:${join(directory, 'test.db')}`;
    execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
        env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe',
    });
    database = new PrismaClient({ datasources: { db: { url } } });
    mocks.prisma = database;

    registerJob({
        kind: 'test.echo',
        input: z.object({ value: z.string() }),
        async run(payload) {
            return { result: payload };
        },
    });
    registerJob({
        kind: 'test.quota',
        input: z.object({}),
        quotaKind: 'vocab',
        async run() {
            return { result: null };
        },
    });
}, 120000);

beforeEach(async () => {
    mocks.quotaRejection = null;
    mocks.afterCallbacks.length = 0;
    mocks.session.user = { id: 'job-user', email: 'job@example.com', role: 'user' };
    await database.asyncJob.deleteMany();
    await database.user.deleteMany();
    await database.user.createMany({
        data: [
            { id: 'job-user', email: 'job@example.com', password: 'x', name: '任务用户' },
            { id: 'job-other', email: 'other@example.com', password: 'x', name: '其他用户' },
        ],
    });
});

afterAll(async () => {
    await database?.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
});

function post(body: unknown): Request {
    return new Request('http://localhost/api/jobs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });
}

async function createJobViaApi(value = 'hello'): Promise<string> {
    const response = await CREATE(post({ kind: 'test.echo', input: { value }, clientRequestId: `req-${value}` }));
    expect(response.status).toBe(202);
    const data = await response.json() as { job: { id: string; status: string } };
    expect(data.job.status).toBe('queued');
    return data.job.id;
}

describe('/api/jobs', () => {
    it('创建任务返回 202，列表与详情只返回当前用户任务', async () => {
        const id = await createJobViaApi();

        const listResponse = await LIST(new Request('http://localhost/api/jobs?kind=test.echo'));
        expect(listResponse.status).toBe(200);
        const list = await listResponse.json() as { items: Array<{ id: string }> };
        expect(list.items.map((item) => item.id)).toEqual([id]);

        const detailResponse = await GET_ONE(new Request(`http://localhost/api/jobs/${id}`), { params: Promise.resolve({ id }) });
        expect(detailResponse.status).toBe(200);

        mocks.session.user = { id: 'job-other', email: 'other@example.com', role: 'user' };
        const forbiddenResponse = await GET_ONE(new Request(`http://localhost/api/jobs/${id}`), { params: Promise.resolve({ id }) });
        expect(forbiddenResponse.status).toBe(404);
    });

    it('配额不足时返回 403 且不创建任务', async () => {
        mocks.quotaRejection = new Response(JSON.stringify({ error: 'quota' }), { status: 403 });
        const response = await CREATE(post({ kind: 'test.quota', input: {} }));
        expect(response.status).toBe(403);
        expect(await database.asyncJob.count()).toBe(0);
    });

    it('失败任务可重试，其他用户不可重试或删除', async () => {
        const id = await createJobViaApi('retry');
        await database.asyncJob.update({ where: { id }, data: { status: 'failed', error: 'boom' } });

        mocks.session.user = { id: 'job-other', email: 'other@example.com', role: 'user' };
        const otherRetry = await RETRY(new Request(`http://localhost/api/jobs/${id}/retry`, { method: 'POST' }), { params: Promise.resolve({ id }) });
        expect(otherRetry.status).toBe(404);
        const otherDelete = await REMOVE(new Request(`http://localhost/api/jobs/${id}`, { method: 'DELETE' }), { params: Promise.resolve({ id }) });
        expect(otherDelete.status).toBe(404);

        mocks.session.user = { id: 'job-user', email: 'job@example.com', role: 'user' };
        const retryResponse = await RETRY(new Request(`http://localhost/api/jobs/${id}/retry`, { method: 'POST' }), { params: Promise.resolve({ id }) });
        expect(retryResponse.status).toBe(202);
        const retried = await retryResponse.json() as { job: { status: string; attempts: number } };
        expect(retried.job.status).toBe('queued');
        expect(retried.job.attempts).toBe(0);
    });

    it('标记已读并删除已完成任务', async () => {
        const id = await createJobViaApi('read');
        const readResponse = await READ(new Request(`http://localhost/api/jobs/${id}/read`, { method: 'POST' }), { params: Promise.resolve({ id }) });
        expect(readResponse.status).toBe(200);
        expect((await database.asyncJob.findUniqueOrThrow({ where: { id } })).readAt).not.toBeNull();

        const deleteResponse = await REMOVE(new Request(`http://localhost/api/jobs/${id}`, { method: 'DELETE' }), { params: Promise.resolve({ id }) });
        expect(deleteResponse.status).toBe(200);
        expect(await database.asyncJob.count()).toBe(0);
    });

    it('未知任务类型返回 400', async () => {
        const response = await CREATE(post({ kind: 'unknown.kind', input: {} }));
        expect(response.status).toBe(400);
    });
});
