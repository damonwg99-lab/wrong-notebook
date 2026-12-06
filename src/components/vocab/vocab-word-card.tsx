"use client";

import { Check, Pause, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import type { VocabWordItem } from "@/types/vocab";

interface VocabWordCardProps {
    word: VocabWordItem;
    onMarkKnown: (word: VocabWordItem) => void;
    onSuspend: (word: VocabWordItem) => void;
    onDelete: (word: VocabWordItem) => void;
}

const STATUS_KEY: Record<string, string> = {
    new: "statusNew",
    learning: "statusLearning",
    review: "statusReview",
    mastered: "statusMastered",
    suspended: "statusSuspended",
};

export function VocabWordCard({ word, onMarkKnown, onSuspend, onDelete }: VocabWordCardProps) {
    const { t } = useLanguage();
    const statusKey = STATUS_KEY[word.status] ?? "statusNew";
    const due = word.dueAt ? new Date(word.dueAt).toLocaleDateString() : "—";
    return (
        <Card className="overflow-hidden">
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-semibold">{word.lemma}</span>
                        {word.phonetic && <span className="text-sm text-muted-foreground">/{word.phonetic}/</span>}
                        {word.pos && <span className="text-xs text-muted-foreground">{word.pos}</span>}
                        <Badge variant="secondary">{t.vocab[statusKey as keyof typeof t.vocab]}</Badge>
                        {word.isLeech && <Badge variant="destructive">{t.vocab.leech}</Badge>}
                    </div>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{word.meaningZh}</p>
                    {word.sourceText && <p className="line-clamp-1 text-xs text-muted-foreground">{word.sourceText}</p>}
                    <p className="text-xs text-muted-foreground">{t.vocab.dueAt}: {due}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                    <Button type="button" variant="ghost" size="icon" onClick={() => onMarkKnown(word)} aria-label={t.vocab.markKnown}>
                        <Check className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" onClick={() => onSuspend(word)} aria-label={t.vocab.suspend}>
                        <Pause className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive" onClick={() => onDelete(word)} aria-label={t.vocab.delete}>
                        <Trash2 className="h-4 w-4" />
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}
