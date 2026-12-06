"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Camera, Plus, Printer, Sparkles } from "lucide-react";
import { ImageCaptureButton } from "@/components/capture/image-capture-button";
import { JobList } from "@/components/jobs/job-list";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PageLoading } from "@/components/ui/page-loading";
import { VocabBookCard } from "@/components/vocab/vocab-book-card";
import { VocabExtractDialog } from "@/components/vocab/vocab-extract-dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { fetchAsyncJob, markAsyncJobRead } from "@/lib/jobs/client";
import type { AsyncJobSummary } from "@/lib/jobs/types";
import { usePageTitle } from "@/lib/page-title";
import type { VocabBookSummary, VocabCandidate, VocabStats } from "@/types/vocab";

interface VocabJobResult {
    candidates?: VocabCandidate[];
    textLength?: number;
}

export default function VocabPage() {
    const { t, language } = useLanguage();
    usePageTitle(t.vocab.title);
    const [books, setBooks] = useState<VocabBookSummary[]>([]);
    const [stats, setStats] = useState<VocabStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [createOpen, setCreateOpen] = useState(false);
    const [name, setName] = useState("");
    const [candidatePrefill, setCandidatePrefill] = useState<VocabCandidate[]>([]);
    const [extractVersion, setExtractVersion] = useState(0);
    const [jobRefreshKey, setJobRefreshKey] = useState(0);
    const [extractOpen, setExtractOpen] = useState(() => (
        typeof window !== "undefined"
        && new URLSearchParams(window.location.search).get("capture") === "1"
    ));

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [bookResult, statsResult] = await Promise.all([
                apiClient.get<{ items: VocabBookSummary[] }>("/api/vocab/books"),
                apiClient.get<VocabStats>("/api/vocab/stats"),
            ]);
            setBooks(bookResult.items);
            setStats(statsResult);
        } catch (error) {
            frontendLogger.error("[Vocab]", "Failed to load vocab overview", { error });
            toast.error(t.vocab.loadFailed);
        } finally {
            setLoading(false);
        }
    }, [t.vocab.loadFailed]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 进入页面时加载生词本
        load();
    }, [load]);

    const createBook = async () => {
        if (!name.trim()) return;
        try {
            await apiClient.post<VocabBookSummary>("/api/vocab/books", { name: name.trim() });
            setCreateOpen(false);
            setName("");
            await load();
        } catch {
            toast.error(t.vocab.loadFailed);
        }
    };

    const removeBook = async (book: VocabBookSummary) => {
        if (!await confirmDialog(`${t.vocab.delete}：${book.name}?`)) return;
        try {
            await apiClient.delete(`/api/vocab/books/${book.id}`);
            await load();
        } catch {
            toast.error(t.vocab.loadFailed);
        }
    };

    const openCandidates = async (job: AsyncJobSummary) => {
        try {
            const detail = await fetchAsyncJob(job.id);
            const result = detail.result as VocabJobResult | null;
            const candidates = result?.candidates ?? [];
            if (candidates.length === 0) {
                toast.info(t.vocab.noCandidates);
                return;
            }
            setCandidatePrefill(candidates);
            setExtractVersion((value) => value + 1);
            setExtractOpen(true);
            await markAsyncJobRead(job.id);
        } catch {
            toast.error(t.vocab.loadFailed);
        }
    };

    if (loading) return <PageLoading />;
    const firstBook = books[0];
    return (
        <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
            <PageHeader
                title={t.vocab.title}
                description={t.vocab.subtitle}
                actions={(
                    <>
                        <Button asChild variant="outline"><Link href="/vocab/review"><Sparkles className="mr-2 h-4 w-4" />{t.vocab.review}</Link></Button>
                        {firstBook && <Button asChild variant="outline"><Link href={`/vocab/print?bookId=${firstBook.id}`}><Printer className="mr-2 h-4 w-4" />{t.vocab.print}</Link></Button>}
                        {firstBook && (
                            <ImageCaptureButton
                                kind="vocab.extract"
                                label={t.vocab.capture}
                                icon={<Camera className="mr-2 h-4 w-4" />}
                                variant="outline"
                                buildInput={({ dataUrl, mimeType }) => ({
                                    imageBase64: dataUrl,
                                    mimeType,
                                    bookId: firstBook.id,
                                    language,
                                })}
                                onCreated={() => setJobRefreshKey((value) => value + 1)}
                            />
                        )}
                        {firstBook && <Button type="button" onClick={() => { setCandidatePrefill([]); setExtractVersion((value) => value + 1); setExtractOpen(true); }}><BookOpen className="mr-2 h-4 w-4" />{t.vocab.extract}</Button>}
                    </>
                )}
            />
            <JobList
                kind="vocab.extract"
                actionLabel={t.vocab.viewCandidates}
                onAction={openCandidates}
                refreshSignal={jobRefreshKey}
            />
            {stats && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                        { label: t.vocab.statsTotal, value: stats.total },
                        { label: t.vocab.statsMastered, value: stats.mastered },
                        { label: t.vocab.statsDue, value: stats.dueToday },
                        { label: t.vocab.statsStreak, value: stats.streak },
                    ].map((item) => (
                        <Card key={item.label}><CardContent className="p-4">
                            <p className="text-xs text-muted-foreground">{item.label}</p>
                            <p className="text-2xl font-semibold">{item.value}</p>
                        </CardContent></Card>
                    ))}
                </div>
            )}
            <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">{t.vocab.books}</h2>
                <Button type="button" size="sm" variant="outline" onClick={() => setCreateOpen(true)}><Plus className="mr-1 h-4 w-4" />{t.vocab.newBook}</Button>
            </div>
            {books.length === 0 ? (
                <p className="py-12 text-center text-muted-foreground">{t.vocab.emptyBooks}</p>
            ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                    {books.map((book) => <VocabBookCard key={book.id} book={book} onDelete={removeBook} />)}
                </div>
            )}
            {firstBook && (
                <VocabExtractDialog
                    key={extractVersion}
                    open={extractOpen}
                    onOpenChange={(next) => {
                        setExtractOpen(next);
                        if (!next) setCandidatePrefill([]);
                    }}
                    bookId={firstBook.id}
                    initialCandidates={candidatePrefill}
                    onAdded={load}
                />
            )}
            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                <DialogContent className="max-w-sm">
                    <DialogHeader><DialogTitle>{t.vocab.newBook}</DialogTitle></DialogHeader>
                    <Input value={name} onChange={(event) => setName(event.target.value)} placeholder={t.vocab.bookName} />
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>{t.vocab.cancel}</Button>
                        <Button type="button" onClick={createBook} disabled={!name.trim()}>{t.vocab.add}</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
