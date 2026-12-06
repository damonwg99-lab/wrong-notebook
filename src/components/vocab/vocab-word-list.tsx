"use client";

import { VocabWordCard } from "@/components/vocab/vocab-word-card";
import { useLanguage } from "@/contexts/LanguageContext";
import type { VocabWordItem } from "@/types/vocab";

interface VocabWordListProps {
    words: VocabWordItem[];
    onMarkKnown: (word: VocabWordItem) => void;
    onSuspend: (word: VocabWordItem) => void;
    onDelete: (word: VocabWordItem) => void;
}

export function VocabWordList({ words, onMarkKnown, onSuspend, onDelete }: VocabWordListProps) {
    const { t } = useLanguage();
    if (words.length === 0) {
        return <p className="py-12 text-center text-muted-foreground">{t.vocab.noWords}</p>;
    }
    return (
        <div className="space-y-2">
            {words.map((word) => (
                <VocabWordCard
                    key={word.id}
                    word={word}
                    onMarkKnown={onMarkKnown}
                    onSuspend={onSuspend}
                    onDelete={onDelete}
                />
            ))}
        </div>
    );
}
