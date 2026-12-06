"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAsyncJob, fetchAsyncJobs, isJobActive } from './client';
import type { AsyncJobDetail, AsyncJobSummary } from './types';

export function useJobs(kind: string | undefined, enabled = true) {
    const [jobs, setJobs] = useState<AsyncJobSummary[]>([]);
    const [loading, setLoading] = useState(false);
    const jobsRef = useRef<AsyncJobSummary[]>([]);

    const refresh = useCallback(async () => {
        if (!enabled) return;
        setLoading(true);
        try {
            const next = await fetchAsyncJobs({ kind, limit: 10 });
            jobsRef.current = next;
            setJobs(next);
        } finally {
            setLoading(false);
        }
    }, [enabled, kind]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 进入页面加载任务列表
        void refresh();
        const timer = setInterval(() => {
            if (jobsRef.current.some(isJobActive)) void refresh();
        }, 3000);
        return () => clearInterval(timer);
    }, [refresh]);

    return { jobs, loading, refresh };
}

export function useJob(jobId: string | null, enabled = true) {
    const [job, setJob] = useState<AsyncJobDetail | null>(null);
    const [error, setError] = useState(false);
    const jobRef = useRef<AsyncJobDetail | null>(null);

    const refresh = useCallback(async () => {
        if (!jobId || !enabled) return;
        try {
            const next = await fetchAsyncJob(jobId);
            jobRef.current = next;
            setJob(next);
            setError(false);
        } catch {
            setError(true);
        }
    }, [enabled, jobId]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 任务详情首次加载
        void refresh();
        if (!jobId || !enabled) return;
        const timer = setInterval(() => {
            if (!jobRef.current || isJobActive(jobRef.current)) void refresh();
        }, 2000);
        return () => clearInterval(timer);
    }, [enabled, jobId, refresh]);

    return { job, error, refresh };
}
