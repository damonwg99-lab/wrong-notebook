"use client";

import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import type { AsyncJobSummary } from "@/lib/jobs/types";

interface JobCardProps {
    job: AsyncJobSummary;
    actionLabel?: string;
    onAction?: (job: AsyncJobSummary) => void;
    onRetry?: (job: AsyncJobSummary) => void;
    onDismiss?: (job: AsyncJobSummary) => void;
}

const STATUS_LABEL: Record<string, string> = {
    queued: "queued",
    running: "running",
    succeeded: "succeeded",
    failed: "failed",
    canceled: "canceled",
};

export function JobCard({ job, actionLabel, onAction, onRetry, onDismiss }: JobCardProps) {
    const { t } = useLanguage();
    const active = job.status === "queued" || job.status === "running";
    const statusKey = STATUS_LABEL[job.status] ?? "failed";
    return (
        <Card className="border-dashed">
            <CardContent className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">
                            {job.kind === "vocab.extract" ? t.jobs.vocabExtract : job.kind === "note.ocr" ? t.jobs.noteOcr : job.kind}
                        </span>
                        <Badge variant={job.status === "failed" ? "destructive" : "secondary"}>
                            {active && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                            {t.jobs[statusKey as keyof typeof t.jobs]}
                        </Badge>
                        {job.progressTotal ? <span className="text-xs text-muted-foreground">{job.progressDone}/{job.progressTotal}</span> : null}
                    </div>
                    {job.error && (
                        <p className="flex items-start gap-1 text-xs text-destructive">
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            {job.kind === "note.ocr" && job.entityId ? t.jobs.ocrFailedNote : job.error}
                        </p>
                    )}
                    {job.status === "succeeded" && !job.error && (
                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                            <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                            {t.jobs.succeeded}
                        </p>
                    )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-1">
                    {job.status === "succeeded" && (
                        job.link
                            ? <Button asChild size="sm" variant="outline"><Link href={job.link}>{actionLabel ?? t.jobs.open}</Link></Button>
                            : onAction && <Button type="button" size="sm" variant="outline" onClick={() => onAction(job)}>{actionLabel ?? t.jobs.open}</Button>
                    )}
                    {job.status === "failed" && job.entityId && job.link && (
                        <Button asChild size="sm" variant="outline"><Link href={job.link}>{t.jobs.open}</Link></Button>
                    )}
                    {job.status === "failed" && onRetry && job.attempts < job.maxAttempts && (
                        <Button type="button" size="sm" variant="outline" onClick={() => onRetry(job)}><RefreshCw className="mr-1 h-3.5 w-3.5" />{t.jobs.retry}</Button>
                    )}
                    {onDismiss && (
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => onDismiss(job)} aria-label={t.jobs.dismiss}>
                            <X className="h-4 w-4" />
                        </Button>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
