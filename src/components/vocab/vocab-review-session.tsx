"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { frontendLogger } from "@/lib/frontend-logger";
import type { VocabDueQueue, VocabWordItem } from "@/types/vocab";

type Rating = "again" | "hard" | "good" | "easy";

const RATING_KEYS: Array<{ rating: Rating; key: "again" | "hard" | "good" | "easy" }> = [
    { rating: "again", key: "again" },
    { rating: "hard", key: "hard" },
    { rating: "good", key: "good" },
    { rating: "easy", key: "easy" },
];

function blankWord(text: string | null, surface: string): string {
    if (!text) return surface;
    return text.replace(new RegExp(surface.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "____");
}

export function VocabReviewSession({ bookId }: { bookId?: string }) {
    const { t } = useLanguage();
    const [queue, setQueue] = useState<VocabDueQueue | null>(null);
    const [index, setIndex] = useState(0);
    const [revealed, setRevealed] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError(false);
        try {
            const result = await apiClient.get<VocabDueQueue>(`/api/vocab/due${bookId ? `?bookId=${encodeURIComponent(bookId)}` : ""}`);
            setQueue(result);
            setIndex(0);
            setRevealed(false);
        } catch (loadError) {
            setError(true);
            frontendLogger.error("[VocabReview]", "Failed to load due words", { error: loadError });
        } finally {
            setLoading(false);
        }
    }, [bookId]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 进入页面时加载今日队列
        load();
    }, [load]);

    const current: VocabWordItem | undefined = queue?.words[index];

    const rate = useCallback(async (rating: Rating) => {
        if (!current || submitting) return;
        setSubmitting(true);
        try {
            await apiClient.post<{ word: VocabWordItem; nextDueAt: string }>(`/api/vocab/words/${current.id}/review`, { rating });
            setRevealed(false);
            setIndex((value) => value + 1);
        } catch (submitError) {
            frontendLogger.error("[VocabReview]", "Failed to submit review", { error: submitError });
        } finally {
            setSubmitting(false);
        }
    }, [current, submitting]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (!current) return;
            if (event.code === "Space") {
                event.preventDefault();
                setRevealed(true);
                return;
            }
            if (!revealed) return;
            const rating = ["again", "hard", "good", "easy"][Number(event.key) - 1] as Rating | undefined;
            if (rating) void rate(rating);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [current, revealed, rate]);

    if (loading) {
        return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
    }
    if (error) {
        return (
            <div className="space-y-3 py-12 text-center">
                <p className="text-muted-foreground">{t.vocab.loadFailed}</p>
                <Button type="button" onClick={load}>{t.vocab.retry}</Button>
            </div>
        );
    }
    if (!queue || queue.words.length === 0 || !current) {
        return (
            <div className="space-y-3 py-12 text-center">
                <p className="text-lg font-medium">{t.vocab.done}</p>
                <Button asChild variant="outline"><Link href="/vocab">{t.vocab.title}</Link></Button>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span>{t.vocab.progress.replace("{done}", String(index)).replace("{total}", String(queue.words.length))}</span>
                <Badge variant="secondary">{queue.newCount} {t.vocab.newWords} · {queue.dueCount} {t.vocab.dueWords}</Badge>
            </div>
            <Card>
                <CardContent className="space-y-4 p-6">
                    <p className="text-lg leading-relaxed">{blankWord(current.sourceText, current.surface)}</p>
                    {!revealed ? (
                        <Button type="button" className="w-full" onClick={() => setRevealed(true)}>
                            {t.vocab.showAnswer}
                        </Button>
                    ) : (
                        <div className="space-y-2 border-t pt-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-2xl font-semibold">{current.surface}</span>
                                {current.phonetic && <span className="text-sm text-muted-foreground">/{current.phonetic}/</span>}
                                {current.pos && <span className="text-xs text-muted-foreground">{current.pos}</span>}
                            </div>
                            <p>{current.meaningZh}</p>
                            {current.exampleEn && <p className="text-sm text-muted-foreground">{current.exampleEn}</p>}
                            {current.exampleZh && <p className="text-sm text-muted-foreground">{current.exampleZh}</p>}
                            <div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4">
                                {RATING_KEYS.map(({ rating, key }) => (
                                    <Button
                                        key={rating}
                                        type="button"
                                        variant={rating === "good" ? "default" : "outline"}
                                        disabled={submitting}
                                        onClick={() => void rate(rating)}
                                    >
                                        {t.vocab[key]}
                                    </Button>
                                ))}
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
