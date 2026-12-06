"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { PageLoading } from "@/components/ui/page-loading";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/feedback";
import { usePageTitle } from "@/lib/page-title";
import type { VocabBookSummary, VocabWordItem, VocabWordListResponse } from "@/types/vocab";

type PrintMode = "word" | "meaning" | "both" | "example";
const MODES: PrintMode[] = ["word", "meaning", "both", "example"];

function blankWord(text: string | null, surface: string): string {
    if (!text) return "________________";
    return text.replace(new RegExp(surface.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "________");
}

function PrintContent() {
    const { t } = useLanguage();
    usePageTitle(t.vocab.printTitle);
    const searchParams = useSearchParams();
    const [bookId, setBookId] = useState(searchParams.get("bookId") ?? "");
    const [mode, setMode] = useState<PrintMode>((searchParams.get("mode") as PrintMode) || "word");
    const [columns, setColumns] = useState(Number(searchParams.get("columns")) || 2);
    const [books, setBooks] = useState<VocabBookSummary[]>([]);
    const [words, setWords] = useState<VocabWordItem[]>([]);
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const bookResult = await apiClient.get<{ items: VocabBookSummary[] }>("/api/vocab/books");
            setBooks(bookResult.items);
            const target = bookId || bookResult.items[0]?.id;
            if (!target) {
                setWords([]);
                return;
            }
            if (!bookId) setBookId(target);
            const wordResult = await apiClient.get<VocabWordListResponse>(`/api/vocab/words?bookId=${encodeURIComponent(target)}&pageSize=1000`);
            setWords(wordResult.items);
        } catch {
            toast.error(t.vocab.loadFailed);
        } finally {
            setLoading(false);
        }
    }, [bookId, t.vocab.loadFailed]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 打印页加载词表
        load();
    }, [load]);

    const updateUrl = (nextBookId: string, nextMode: PrintMode, nextColumns: number) => {
        const params = new URLSearchParams();
        params.set("bookId", nextBookId);
        params.set("mode", nextMode);
        params.set("columns", String(nextColumns));
        window.history.replaceState(null, "", `/vocab/print?${params.toString()}`);
    };

    if (loading) return <PageLoading />;

    return (
        <div className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-6">
            <div className="print:hidden">
                <PageHeader title={t.vocab.printTitle} backHref={`/vocab/${bookId}`} />
            </div>
            <div className="flex flex-wrap items-end gap-3 rounded-lg border p-3 print:hidden">
                <label className="space-y-1 text-sm">
                    <span className="block text-muted-foreground">{t.vocab.books}</span>
                    <select
                        value={bookId}
                        onChange={(event) => { setBookId(event.target.value); updateUrl(event.target.value, mode, columns); }}
                        className="h-9 rounded-md border bg-transparent px-2"
                    >
                        {books.map((book) => <option key={book.id} value={book.id}>{book.name}</option>)}
                    </select>
                </label>
                <label className="space-y-1 text-sm">
                    <span className="block text-muted-foreground">{t.vocab.printMode}</span>
                    <select
                        value={mode}
                        onChange={(event) => { const next = event.target.value as PrintMode; setMode(next); updateUrl(bookId, next, columns); }}
                        className="h-9 rounded-md border bg-transparent px-2"
                    >
                        {MODES.map((item) => <option key={item} value={item}>{t.vocab[`mode${item.charAt(0).toUpperCase()}${item.slice(1)}` as keyof typeof t.vocab]}</option>)}
                    </select>
                </label>
                <label className="space-y-1 text-sm">
                    <span className="block text-muted-foreground">{t.vocab.columns}</span>
                    <select
                        value={columns}
                        onChange={(event) => { const next = Number(event.target.value); setColumns(next); updateUrl(bookId, mode, next); }}
                        className="h-9 rounded-md border bg-transparent px-2"
                    >
                        {[2, 3, 4].map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                </label>
                <Button type="button" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />{t.vocab.printAction}</Button>
            </div>
            <div
                className="grid gap-x-6 gap-y-3"
                style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
            >
                {words.map((word) => (
                    <div key={word.id} className="break-inside-avoid border-b border-dotted py-1 text-sm">
                        {mode === "word" && <span className="font-medium">{word.lemma}</span>}
                        {mode === "meaning" && <span>{word.meaningZh}</span>}
                        {mode === "both" && <span><b>{word.lemma}</b> — {word.meaningZh}</span>}
                        {mode === "example" && <span>{blankWord(word.sourceText, word.surface)}</span>}
                    </div>
                ))}
            </div>
        </div>
    );
}

export default function VocabPrintPage() {
    return (
        <Suspense fallback={<PageLoading />}>
            <PrintContent />
        </Suspense>
    );
}
