"use client";

import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import type { VocabCandidate } from "@/types/vocab";

interface VocabCandidateListProps {
    candidates: VocabCandidate[];
    selected: Set<string>;
    onChange: (next: Set<string>) => void;
}

/** 生词候选勾选列表：任务校对页与提取弹窗共用 */
export function VocabCandidateList({ candidates, selected, onChange }: VocabCandidateListProps) {
    return (
        <div className="space-y-2" data-testid="vocab-candidate-list">
            {candidates.map((candidate) => (
                <label key={candidate.lemma} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 hover:bg-muted/50">
                    <Checkbox
                        checked={selected.has(candidate.lemma)}
                        onCheckedChange={(checked) => {
                            const next = new Set(selected);
                            if (checked === true) next.add(candidate.lemma);
                            else next.delete(candidate.lemma);
                            onChange(next);
                        }}
                    />
                    <span className="min-w-0 flex-1 space-y-1">
                        <span className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{candidate.surface}</span>
                            {candidate.phonetic && <span className="text-xs text-muted-foreground">/{candidate.phonetic}/</span>}
                            {candidate.occurrences > 1 && <Badge variant="secondary">×{candidate.occurrences}</Badge>}
                        </span>
                        <span className="block text-sm text-muted-foreground">{candidate.meaningZh}</span>
                    </span>
                </label>
            ))}
        </div>
    );
}
