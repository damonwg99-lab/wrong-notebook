import { apiClient } from '@/lib/api-client';
import type { AsyncJobDetail, AsyncJobSummary } from './types';

export async function createAsyncJob(input: {
    kind: string;
    input: unknown;
    clientRequestId?: string;
}): Promise<AsyncJobSummary> {
    const result = await apiClient.post<{ job: AsyncJobSummary }>('/api/jobs', input, { timeout: 120000 });
    return result.job;
}

export async function fetchAsyncJobs(options: { kind?: string; limit?: number } = {}): Promise<AsyncJobSummary[]> {
    const params = new URLSearchParams();
    if (options.kind) params.set('kind', options.kind);
    if (options.limit) params.set('limit', String(options.limit));
    const result = await apiClient.get<{ items: AsyncJobSummary[] }>(`/api/jobs?${params.toString()}`);
    return result.items;
}

export async function fetchAsyncJob(id: string): Promise<AsyncJobDetail> {
    const result = await apiClient.get<{ job: AsyncJobDetail }>(`/api/jobs/${encodeURIComponent(id)}`);
    return result.job;
}

export async function retryAsyncJob(id: string): Promise<AsyncJobSummary> {
    const result = await apiClient.post<{ job: AsyncJobSummary }>(`/api/jobs/${encodeURIComponent(id)}/retry`, {});
    return result.job;
}

export async function deleteAsyncJob(id: string): Promise<void> {
    await apiClient.delete(`/api/jobs/${encodeURIComponent(id)}`);
}

export async function markAsyncJobRead(id: string): Promise<void> {
    await apiClient.post(`/api/jobs/${encodeURIComponent(id)}/read`, {});
}

export function isJobActive(job: Pick<AsyncJobSummary, 'status'>): boolean {
    return job.status === 'queued' || job.status === 'running';
}
