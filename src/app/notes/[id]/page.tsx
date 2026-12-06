"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Copy, Loader2, Pencil, Printer, Trash2 } from "lucide-react";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { NoteEditor } from "@/components/notes/note-editor";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageLoading } from "@/components/ui/page-loading";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { usePageTitle } from "@/lib/page-title";
import type { NoteDetail } from "@/types/note";

export default function NoteDetailPage() {
    const params = useParams<{ id: string }>();
    const router = useRouter();
    const { t } = useLanguage();
    const [note, setNote] = useState<NoteDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState(() => (
        typeof window !== "undefined"
        && new URLSearchParams(window.location.search).get("edit") === "1"
    ));
    const [deleting, setDeleting] = useState(false);
    usePageTitle(note?.title || t.notes.title);

    useEffect(() => {
        if (typeof window === "undefined") return;
        if (new URLSearchParams(window.location.search).get("edit") !== "1") return;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 从任务链接的 ?edit=1 进入编辑模式
        setEditing(true);
    }, []);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setNote(await apiClient.get<NoteDetail>(`/api/notes/${params.id}`));
        } catch (error) {
            frontendLogger.error("[NoteDetail]", "Failed to load note", { error });
            toast.error(t.notes.loadFailed);
            router.push("/notes");
        } finally {
            setLoading(false);
        }
    }, [params.id, router, t.notes.loadFailed]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 进入页面时加载笔记
        load();
    }, [load]);

    const remove = async () => {
        if (!note || !await confirmDialog(t.notes.deleteConfirm)) return;
        setDeleting(true);
        try {
            await apiClient.delete(`/api/notes/${note.id}`);
            router.push("/notes");
        } catch {
            toast.error(t.notes.loadFailed);
        } finally {
            setDeleting(false);
        }
    };

    const copy = async () => {
        if (!note) return;
        try {
            await navigator.clipboard.writeText(note.content);
            toast.success(t.notes.copyMarkdown);
        } catch {
            toast.error(t.notes.loadFailed);
        }
    };

    if (loading || !note) return <PageLoading />;

    const kindLabel = t.notes.kinds[note.kind as keyof typeof t.notes.kinds] ?? note.kind;
    const sourceLabel = note.sourceType
        ? t.notes.sourceTypes[note.sourceType as keyof typeof t.notes.sourceTypes] ?? note.sourceType
        : null;

    return (
        <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6">
            <div className="print:hidden">
                <PageHeader
                    title={note.title}
                    backHref="/notes"
                    actions={(
                        <>
                            <Button type="button" variant="outline" onClick={() => setEditing((value) => !value)}><Pencil className="mr-2 h-4 w-4" />{t.notes.edit}</Button>
                            <Button type="button" variant="outline" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />{t.notes.print}</Button>
                            <Button type="button" variant="outline" onClick={copy}><Copy className="mr-2 h-4 w-4" />{t.notes.copyMarkdown}</Button>
                            <Button type="button" variant="ghost" className="text-destructive" onClick={remove} disabled={deleting}>
                                {deleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}{t.notes.delete}
                            </Button>
                        </>
                    )}
                />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <Badge variant="secondary">{kindLabel}</Badge>
                {sourceLabel && <Badge variant="outline">{sourceLabel}</Badge>}
                {note.sourceLabel && <span>{note.sourceLabel}</span>}
                <span>{new Date(note.noteDate).toLocaleDateString()}</span>
                {note.createdByName && <span>{t.notes.recordedBy.replace("{name}", note.createdByName)}</span>}
            </div>
            <h1 className="hidden text-2xl font-bold print:block">{note.title}</h1>
            {note.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                    {note.tags.map((tag) => <Badge key={tag.id} variant="outline">{tag.name}</Badge>)}
                </div>
            )}
            {editing ? (
                <>
                    {note.ocrText && (
                        <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm print:hidden">
                            {t.notes.ocrEditHint}
                        </div>
                    )}
                    <NoteEditor
                        note={note}
                        onSaved={(updated) => { setNote(updated); setEditing(false); }}
                        onCancel={() => setEditing(false)}
                    />
                </>
            ) : (
                <article className="rounded-lg border p-4 sm:p-6">
                    <MarkdownRenderer
                        content={note.content}
                        resolveImageSrc={(src) => src.startsWith("note-image:")
                            ? `/api/notes/images/${src.slice("note-image:".length)}`
                            : src}
                    />
                </article>
            )}
            {note.ocrText && (
                <details className="rounded-lg border p-4 print:hidden">
                    <summary className="cursor-pointer text-sm font-medium">{t.notes.ocrText}</summary>
                    <pre className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{note.ocrText}</pre>
                </details>
            )}
            {note.images.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {note.images.map((image) => (
                        <a key={image.id} href={image.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded border">
                            <img src={image.url} alt="" className="h-24 w-full object-cover" />
                        </a>
                    ))}
                </div>
            )}
        </div>
    );
}
