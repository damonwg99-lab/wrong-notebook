"use client";

import { useEffect, useRef } from "react";
import { JobCard } from "@/components/jobs/job-card";
import { deleteAsyncJob, retryAsyncJob } from "@/lib/jobs/client";
import { useJobs } from "@/lib/jobs/use-job";
import type { AsyncJobSummary } from "@/lib/jobs/types";

interface JobListProps {
    kind: string;
    actionLabel?: string;
    onAction?: (job: AsyncJobSummary) => void;
    /** 某个任务刚刚成功（每次成功只回调一次） */
    onJobSucceeded?: (job: AsyncJobSummary) => void;
    /** 递增该值可让列表立即重新拉取（例如刚创建任务后） */
    refreshSignal?: number;
}

/** 页面顶部的最近任务列表：只显示当前 kind，完成后可查看/重试/清除 */
export function JobList({ kind, actionLabel, onAction, onJobSucceeded, refreshSignal }: JobListProps) {
    const { jobs, refresh } = useJobs(kind);
    const seenSucceeded = useRef(new Set<string>());
    const lastRefreshSignal = useRef(refreshSignal);

    useEffect(() => {
        if (refreshSignal === undefined || refreshSignal === lastRefreshSignal.current) return;
        lastRefreshSignal.current = refreshSignal;
        void refresh();
    }, [refresh, refreshSignal]);

    useEffect(() => {
        for (const job of jobs) {
            if (job.status !== "succeeded" || seenSucceeded.current.has(job.id)) continue;
            seenSucceeded.current.add(job.id);
            onJobSucceeded?.(job);
        }
    }, [jobs, onJobSucceeded]);

    if (jobs.length === 0) return null;

    const retry = async (job: AsyncJobSummary) => {
        await retryAsyncJob(job.id);
        await refresh();
    };

    const dismiss = async (job: AsyncJobSummary) => {
        await deleteAsyncJob(job.id);
        await refresh();
    };

    return (
        <section className="space-y-2" aria-live="polite">
            {jobs.map((job) => (
                <JobCard
                    key={job.id}
                    job={job}
                    actionLabel={actionLabel}
                    onAction={onAction}
                    onRetry={(item) => void retry(item)}
                    onDismiss={(item) => void dismiss(item)}
                />
            ))}
        </section>
    );
}
