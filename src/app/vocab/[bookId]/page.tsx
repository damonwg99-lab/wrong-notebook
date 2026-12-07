"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageLoading } from "@/components/ui/page-loading";
import { VocabExtractDialog } from "@/components/vocab/vocab-extract-dialog";
import { VocabLookupSheet } from "@/components/vocab/vocab-lookup-sheet";
import { VocabWordList } from "@/components/vocab/vocab-word-list";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { usePageTitle } from "@/lib/page-title";
import type { VocabBookSummary, VocabCandidate, VocabWordItem, VocabWordListResponse } from "@/types/vocab";

const PAGE_SIZE = 20;
const STATUSES = ["", "new", "learning", "review", "mastered", "suspended"] as const;

export default function VocabBookPage() {
    const params = useParams<{ bookId: string }>();
    const bookId = params.bookId;
    const { t } = useLanguage();
    usePageTitle(t.vocab.title);
    const [book, setBook] = useState<VocabBookSummary | null>(null);
    const [words, setWords] = useState<VocabWordItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState("");
    const [loading, setLoading] = useState(true);
    const [extractOpen, setExtractOpen] = useState(false);
    const [lookupOpen, setLookupOpen] = useState(false);
    const [candidatePrefill, setCandidatePrefill] = useState<VocabCandidate[]>([]);
    const [extractVersion, setExtractVersion] = useState(0);


    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [bookResult, wordResult] = await Promise.all([
                apiClient.get<{ items: VocabBookSummary[] }>("/api/vocab/books"),
                apiClient.get<VocabWordListResponse>(`/api/vocab/words?bookId=${encodeURIComponent(bookId)}&page=${page}&pageSize=${PAGE_SIZE}${status ? `&status=${status}` : ""}${query.trim() ? `&q=${encodeURIComponent(query.trim())}` : ""}`),
            ]);
            setBook(bookResult.items.find((item) => item.id === bookId) ?? null);
            setWords(wordResult.items);
            setTotal(wordResult.total);
        } catch (error) {
            frontendLogger.error("[VocabBook]", "Failed to load words", { error });
            toast.error(t.vocab.loadFailed);
        } finally {
            setLoading(false);
        }
    }, [bookId, page, query, status, t.vocab.loadFailed]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 进入页面/筛选/翻页时加载
        load();
    }, [load]);

    const markKnown = async (word: VocabWordItem) => {
        try {
            await apiClient.post("/api/vocab/known", { lemma: word.lemma });
            await load();
        } catch {
            toast.error(t.vocab.loadFailed);
        }
    };

    const suspend = async (word: VocabWordItem) => {
        try {
            await apiClient.patch(`/api/vocab/words/${word.id}`, { status: "suspended" });
            await load();
        } catch {
            toast.error(t.vocab.loadFailed);
        }
    };

    const remove = async (word: VocabWordItem) => {
        if (!await confirmDialog(`${t.vocab.delete}：${word.lemma}?`)) return;
        try {
            await apiClient.delete(`/api/vocab/words/${word.id}`);
            await load();
        } catch {
            toast.error(t.vocab.loadFailed);
        }
    };

    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (loading && !book) return <PageLoading />;

    return (
        <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6">
            <PageHeader
                title={book?.name ?? t.vocab.title}
                description={`${total} ${t.vocab.words}`}
                backHref="/vocab"
                actions={(
                    <>
                        <Button type="button" variant="outline" onClick={() => setLookupOpen(true)}><Plus className="mr-2 h-4 w-4" />{t.vocab.manualAdd}</Button>
                        <Button type="button" onClick={() => { setCandidatePrefill([]); setExtractVersion((value) => value + 1); setExtractOpen(true); }}>{t.vocab.extract}</Button>
                    </>
                )}
            />
            <div className="flex flex-col gap-2 sm:flex-row">
                <div className="flex flex-1 gap-2">
                    <Input
                        value={query}
                        onChange={(event) => { setQuery(event.target.value); setPage(1); }}
                        placeholder={t.vocab.search}
                    />
                    <Button type="button" variant="outline" size="icon" onClick={() => void load()} aria-label={t.vocab.search}><Search className="h-4 w-4" /></Button>
                </div>
                <select
                    value={status}
                    onChange={(event) => { setStatus(event.target.value); setPage(1); }}
                    className="h-9 rounded-md border bg-transparent px-2 text-sm"
                >
                    {STATUSES.map((value) => (
                        <option key={value || "all"} value={value}>
                            {value ? t.vocab[`status${value.charAt(0).toUpperCase()}${value.slice(1)}` as keyof typeof t.vocab] : t.vocab.allStatus}
                        </option>
                    ))}
                </select>
            </div>
            <VocabWordList words={words} onMarkKnown={markKnown} onSuspend={suspend} onDelete={remove} />
            {pages > 1 && (
                <div className="flex items-center justify-center gap-3">
                    <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>上一页</Button>
                    <span className="text-sm text-muted-foreground">{page} / {pages}</span>
                    <Button type="button" variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>下一页</Button>
                </div>
            )}
            <VocabExtractDialog
                key={extractVersion}
                open={extractOpen}
                onOpenChange={(next) => {
                    setExtractOpen(next);
                    if (!next) setCandidatePrefill([]);
                }}
                bookId={bookId}
                initialCandidates={candidatePrefill}
                onAdded={load}
            />
            <VocabLookupSheet open={lookupOpen} onOpenChange={setLookupOpen} bookId={bookId} onAdded={load} />
        </div>
    );
}
