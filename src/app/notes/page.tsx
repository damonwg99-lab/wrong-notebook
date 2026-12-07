"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { NoteCard } from "@/components/notes/note-card";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageLoading } from "@/components/ui/page-loading";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/feedback";
import { NOTE_KINDS, NOTE_SOURCE_TYPES } from "@/lib/notes/note-kind";
import { usePageTitle } from "@/lib/page-title";
import type { NoteListResponse } from "@/types/note";

const PAGE_SIZE = 20;

export default function NotesPage() {
    const { t } = useLanguage();
    usePageTitle(t.notes.title);
    const [data, setData] = useState<NoteListResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState("");
    const [kind, setKind] = useState("");
    const [sourceType, setSourceType] = useState("");
    const [page, setPage] = useState(1);


    const load = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
            if (query.trim()) params.set("q", query.trim());
            if (kind) params.set("kind", kind);
            if (sourceType) params.set("sourceType", sourceType);
            setData(await apiClient.get<NoteListResponse>(`/api/notes?${params.toString()}`));
        } catch {
            toast.error(t.notes.loadFailed);
        } finally {
            setLoading(false);
        }
    }, [kind, page, query, sourceType, t.notes.loadFailed]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 进入页面/筛选/翻页时加载
        load();
    }, [load]);

    const groups = useMemo(() => {
        const map = new Map<string, NoteListResponse["items"]>();
        for (const note of data?.items ?? []) {
            const day = new Date(note.noteDate).toLocaleDateString();
            map.set(day, [...(map.get(day) ?? []), note]);
        }
        return [...map.entries()];
    }, [data]);

    const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

    return (
        <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6">
            <PageHeader
                title={t.notes.title}
                description={t.notes.subtitle}
                actions={(
                    <>
                        <Button asChild><Link href="/notes/new?kind=classroom"><Plus className="mr-2 h-4 w-4" />{t.notes.newNote}</Link></Button>
                    </>
                )}
            />
            <div className="flex flex-col gap-2 sm:flex-row">
                <div className="flex flex-1 gap-2">
                    <Input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder={t.notes.search} />
                    <Button type="button" variant="outline" size="icon" onClick={() => void load()} aria-label={t.notes.search}><Search className="h-4 w-4" /></Button>
                </div>
                <select value={kind} onChange={(event) => { setKind(event.target.value); setPage(1); }} className="h-9 rounded-md border bg-transparent px-2 text-sm">
                    <option value="">{t.notes.allKinds}</option>
                    {NOTE_KINDS.map((item) => <option key={item} value={item}>{t.notes.kinds[item]}</option>)}
                </select>
                <select value={sourceType} onChange={(event) => { setSourceType(event.target.value); setPage(1); }} className="h-9 rounded-md border bg-transparent px-2 text-sm">
                    <option value="">{t.notes.allSources}</option>
                    {NOTE_SOURCE_TYPES.map((item) => <option key={item} value={item}>{t.notes.sourceTypes[item]}</option>)}
                </select>
            </div>
            {loading && !data ? <PageLoading /> : (data?.items.length ?? 0) === 0 ? (
                <p className="py-16 text-center text-muted-foreground">{t.notes.empty}</p>
            ) : (
                <div className="space-y-5">
                    {groups.map(([day, notes]) => (
                        <section key={day} className="space-y-2">
                            <h2 className="sticky top-0 bg-background/90 py-1 text-xs font-medium text-muted-foreground backdrop-blur">{day}</h2>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {notes.map((note) => <NoteCard key={note.id} note={note} />)}
                            </div>
                        </section>
                    ))}
                </div>
            )}
            {pages > 1 && (
                <div className="flex items-center justify-center gap-3">
                    <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>上一页</Button>
                    <span className="text-sm text-muted-foreground">{page} / {pages}</span>
                    <Button type="button" variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>下一页</Button>
                </div>
            )}
        </div>
    );
}
