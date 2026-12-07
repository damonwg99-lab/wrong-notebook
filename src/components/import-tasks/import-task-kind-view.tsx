"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { VocabCandidateList } from "@/components/vocab/vocab-candidate-list";
import { useLanguage } from "@/contexts/LanguageContext";
import type { ImportTaskDetail, NoteTaskResult, VocabTaskResult } from "@/lib/import/import-task-types";

interface ImportTaskKindViewProps {
    task: ImportTaskDetail;
    onConfirmVocab: (lemmas: string[]) => Promise<void>;
    onRetry: () => void;
}

/**
 * 生词 / 笔记任务的详情视图；错题仍由校对页原有流程处理。
 * 生词任务展示候选勾选，笔记任务展示识别结果与「编辑笔记」入口。
 */
export function ImportTaskKindView({ task, onConfirmVocab, onRetry }: ImportTaskKindViewProps) {
    if (task.kind === "vocab") return <VocabTaskView task={task} onConfirm={onConfirmVocab} onRetry={onRetry} />;
    if (task.kind === "note") return <NoteTaskView task={task} onRetry={onRetry} />;
    return null;
}

function VocabTaskView({ task, onConfirm, onRetry }: { task: ImportTaskDetail; onConfirm: (lemmas: string[]) => Promise<void>; onRetry: () => void }) {
    const { t } = useLanguage();
    const result = task.result as VocabTaskResult | null;
    const candidates = result?.candidates ?? [];
    const [selected, setSelected] = useState<Set<string>>(() => new Set(candidates.map((candidate) => candidate.lemma)));
    const [saving, setSaving] = useState(false);

    if (candidates.length === 0) {
        return (
            <Card data-testid="vocab-task-empty">
                <CardContent className="space-y-3 py-8 text-center">
                    <p className="text-sm text-muted-foreground">{t.vocab.notFound}</p>
                    <Button type="button" variant="outline" onClick={onRetry}>{t.importTasks.retry}</Button>
                </CardContent>
            </Card>
        );
    }

    return (
        <div className="space-y-3" data-testid="vocab-task-review">
            <VocabCandidateList candidates={candidates} selected={selected} onChange={setSelected} />
            <div className="flex justify-end">
                <Button
                    type="button"
                    disabled={saving || selected.size === 0}
                    onClick={async () => {
                        setSaving(true);
                        try {
                            await onConfirm([...selected]);
                        } finally {
                            setSaving(false);
                        }
                    }}
                >
                    {t.vocab.addSelected}
                </Button>
            </div>
        </div>
    );
}

function NoteTaskView({ task, onRetry }: { task: ImportTaskDetail; onRetry: () => void }) {
    const { t } = useLanguage();
    const result = task.result as NoteTaskResult | null;
    return (
        <Card data-testid="note-task-result">
            <CardContent className="space-y-3 py-6">
                <p className="font-medium">{result?.title || t.notes.title}</p>
                {result?.summary && <p className="text-sm text-muted-foreground">{result.summary}</p>}
                {task.status === "failed" && task.error && <p className="text-sm text-destructive">{task.error}</p>}
                <div className="flex flex-wrap gap-2">
                    {task.link && (
                        <Button asChild>
                            <Link href={task.link} data-testid="note-task-link">{t.notes.edit}</Link>
                        </Button>
                    )}
                    {task.status === "failed" && (
                        <Button type="button" variant="outline" onClick={onRetry}>{t.importTasks.retry}</Button>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
