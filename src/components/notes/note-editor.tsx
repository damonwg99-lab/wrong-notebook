"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bold, Eye, ImagePlus, List, Loader2, Pencil, Quote, Save, Trash2 } from "lucide-react";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { FormulaToolbar } from "@/components/notes/formula-toolbar";
import { TagInput } from "@/components/tag-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/feedback";
import { NOTE_KIND_META, NOTE_KINDS, NOTE_SOURCE_TYPES } from "@/lib/notes/note-kind";
import type { NoteKind, NoteSourceType } from "@/lib/notes/note-kind";
import type { NoteDetail, NoteImageDto } from "@/types/note";

interface NoteEditorProps {
    note?: NoteDetail | null;
    initialKind?: NoteKind;
    /** 新建笔记时预填的正文（用于从文件导入） */
    initialContent?: string;
    onSaved: (note: NoteDetail) => void;
    onCancel?: () => void;
}

interface PendingImage {
    clientKey: string;
    dataUrl: string;
    inline: boolean;
}

interface NotebookOption {
    id: string;
    name: string;
    subjectKey: string | null;
    role?: string;
}

const DRAFT_KEY = "note-draft:new";

function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

export function NoteEditor({ note, initialKind = "classroom", initialContent, onSaved, onCancel }: NoteEditorProps) {
    const { t } = useLanguage();
    const [kind, setKind] = useState<NoteKind>((note?.kind as NoteKind) || initialKind);
    const [title, setTitle] = useState(note?.title ?? "");
    const [content, setContent] = useState(note?.content ?? initialContent ?? NOTE_KIND_META[initialKind].template);
    const [ocrText, setOcrText] = useState(note?.ocrText ?? "");
    const [subjectId, setSubjectId] = useState(note?.subjectId ?? "");
    const [subjectKey, setSubjectKey] = useState(note?.subjectKey ?? "");
    const [sourceType, setSourceType] = useState<NoteSourceType | "">((note?.sourceType as NoteSourceType) || "");
    const [sourceLabel, setSourceLabel] = useState(note?.sourceLabel ?? "");
    const [sourceDate, setSourceDate] = useState(note?.sourceDate ? note.sourceDate.slice(0, 10) : "");
    const [noteDate, setNoteDate] = useState(note?.noteDate ? note.noteDate.slice(0, 10) : "");
    const [tagNames, setTagNames] = useState<string[]>(note?.tags.map((tag) => tag.name) ?? []);
    const [notebooks, setNotebooks] = useState<NotebookOption[]>([]);
    const [images, setImages] = useState<NoteImageDto[]>(note?.images ?? []);
    const [pending, setPending] = useState<PendingImage[]>([]);
    const [saving, setSaving] = useState(false);
    const [preview, setPreview] = useState(false);
    const [formulaOpen, setFormulaOpen] = useState(false);
    const [analyzing, setAnalyzing] = useState(false);
    const [ocrResult, setOcrResult] = useState<{ title: string; text: string; summary: string; tags: string[] } | null>(null);
    const [dirty, setDirty] = useState(false);
    const [draft, setDraft] = useState<{ title?: string; content?: string } | null>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const initial = useRef({ title: note?.title ?? "", content: note?.content ?? NOTE_KIND_META[initialKind].template });

    useEffect(() => {
        apiClient.get<NotebookOption[]>("/api/notebooks")
            .then((result) => setNotebooks(result
                .filter((item) => item.role === undefined || item.role === "owner")
                .map((item) => ({ id: item.id, name: item.name, subjectKey: item.subjectKey ?? null, role: item.role }))))
            .catch(() => undefined);
    }, []);

    useEffect(() => {
        if (!note && typeof window !== "undefined") {
            const raw = window.sessionStorage.getItem(DRAFT_KEY);
            if (raw) {
                try {
                    const parsed = JSON.parse(raw) as { title?: string; content?: string };
                    if (parsed.content && parsed.content !== initial.current.content) {
                        // eslint-disable-next-line react-hooks/set-state-in-effect -- 恢复上一次未保存的 sessionStorage 草稿
                        setDraft(parsed);
                    }
                } catch {
                    // 忽略损坏的草稿
                }
            }
        }
    }, [note]);

    const markDirty = () => setDirty(true);

    useEffect(() => {
        if (!dirty || note || typeof window === "undefined") return;
        window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ title, content }));
    }, [dirty, note, title, content]);

    useEffect(() => {
        if (!dirty) return;
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }, [dirty]);

    const insertAtCursor = useCallback((snippet: string) => {
        const el = textareaRef.current;
        if (!el) {
            setContent((value) => value + snippet);
            return;
        }
        const start = el.selectionStart;
        const end = el.selectionEnd;
        setContent((value) => value.slice(0, start) + snippet + value.slice(end));
        requestAnimationFrame(() => {
            el.focus();
            el.setSelectionRange(start + snippet.length, start + snippet.length);
        });
        markDirty();
    }, []);

    const addFiles = async (files: FileList | null) => {
        if (!files?.length) return;
        const remaining = Math.max(0, 9 - images.length - pending.length);
        const list = Array.from(files).slice(0, remaining);
        for (const file of list) {
            if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
                toast.error(t.notes.imageOnly);
                continue;
            }
            const dataUrl = await readFileAsDataUrl(file);
            const clientKey = `k${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            setPending((value) => [...value, { clientKey, dataUrl, inline: false }]);
        }
        markDirty();
    };

    const insertImage = (token: string) => {
        insertAtCursor(`\n![图片](${token})\n`);
    };

    const removeExistingImage = async (id: string) => {
        try {
            await apiClient.delete(`/api/notes/images/${id}`);
            setImages((value) => value.filter((item) => item.id !== id));
        } catch {
            toast.error(t.notes.loadFailed);
        }
    };

    const urlToDataUrl = async (url: string): Promise<string> => {
        const response = await fetch(url);
        const blob = await response.blob();
        return readFileAsDataUrl(new File([blob], "note-image", { type: blob.type || "image/png" }));
    };

    const analyzeImage = async (dataUrl: string) => {
        setAnalyzing(true);
        try {
            const mimeType = dataUrl.slice(5, dataUrl.indexOf(";")) || "image/png";
            const result = await apiClient.post<{ title: string; text: string; summary: string; tags: string[] }>("/api/notes/analyze", {
                imageBase64: dataUrl,
                mimeType,
                subject: subjectKey || null,
                candidateTags: [],
            });
            setOcrResult(result);
            setOcrText(result.text);
            if (!title.trim() && result.title) setTitle(result.title);
            markDirty();
        } catch {
            toast.error(t.notes.loadFailed);
        } finally {
            setAnalyzing(false);
        }
    };

    const save = async () => {
        setSaving(true);
        try {
            const payload = {
                kind,
                title: title.trim(),
                content,
                subjectId: subjectId || null,
                subjectKey: subjectKey || null,
                sourceType: sourceType || null,
                sourceLabel: sourceLabel.trim() || null,
                sourceDate: sourceDate ? new Date(`${sourceDate}T00:00:00`) : null,
                noteDate: noteDate ? new Date(`${noteDate}T00:00:00`) : null,
                ocrText: ocrText || null,
                tagNames,
                images: [
                    ...images.map((image) => ({ id: image.id, inline: image.inline, order: image.order })),
                    ...pending.map((image, index) => ({ clientKey: image.clientKey, dataUrl: image.dataUrl, inline: image.inline, order: images.length + index })),
                ],
            };
            const saved = note
                ? await apiClient.patch<NoteDetail>(`/api/notes/${note.id}`, payload)
                : await apiClient.post<NoteDetail>("/api/notes", payload);
            setDirty(false);
            if (typeof window !== "undefined") window.sessionStorage.removeItem(DRAFT_KEY);
            toast.success(t.notes.saved);
            onSaved(saved);
        } catch {
            toast.error(t.notes.loadFailed);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-4 pb-24 sm:pb-0">
            <div className="flex flex-wrap gap-1.5">
                {NOTE_KINDS.map((item) => (
                    <Button
                        key={item}
                        type="button"
                        size="sm"
                        variant={kind === item ? "default" : "outline"}
                        className="rounded-full"
                        onClick={() => { setKind(item); markDirty(); }}
                    >
                        {t.notes.kinds[item]}
                    </Button>
                ))}
            </div>
            <Input
                value={title}
                onChange={(event) => { setTitle(event.target.value); markDirty(); }}
                placeholder={t.notes.titlePlaceholder}
                className="h-12 border-0 border-b px-0 text-lg font-semibold shadow-none focus-visible:ring-0"
            />
            {draft && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                    <span>{t.notes.draftFound}</span>
                    <Button type="button" size="sm" variant="outline" onClick={() => { setTitle(draft.title ?? ""); setContent(draft.content ?? ""); setDraft(null); setDirty(true); }}>{t.notes.restoreDraft}</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => { setDraft(null); window.sessionStorage.removeItem(DRAFT_KEY); }}>{t.notes.discardDraft}</Button>
                </div>
            )}
            <div className="flex flex-wrap items-center gap-1 rounded-lg border p-1">
                {[
                    { icon: <Bold className="h-4 w-4" />, label: t.notes.bold, snippet: "**粗体**" },
                    { icon: <List className="h-4 w-4" />, label: t.notes.bulletList, snippet: "\n- 项目\n" },
                    { icon: <Quote className="h-4 w-4" />, label: t.notes.quote, snippet: "\n> 引用\n" },
                    { icon: <span className="text-xs font-semibold">T</span>, label: t.notes.table, snippet: "\n| 列1 | 列2 |\n| --- | --- |\n| 内容 | 内容 |\n" },
                ].map((item) => (
                    <Button
                        key={item.label}
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        title={item.label}
                        aria-label={item.label}
                        onClick={() => insertAtCursor(item.snippet)}
                    >
                        {item.icon}
                    </Button>
                ))}
                <Button
                    type="button"
                    size="sm"
                    variant={formulaOpen ? "default" : "ghost"}
                    className="h-8 px-2"
                    onClick={() => setFormulaOpen((value) => !value)}
                >
                    {t.notes.formula}
                </Button>
                <label
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
                    title={t.notes.addImage}
                >
                    <ImagePlus className="h-4 w-4" />
                    <input type="file" accept="image/*" multiple className="hidden" onChange={(event) => { void addFiles(event.target.files); event.target.value = ""; }} />
                </label>
                <div className="ml-auto flex items-center gap-1">
                    <Button type="button" variant="outline" size="sm" onClick={() => setPreview((value) => !value)}>
                        {preview ? <Pencil className="mr-1 h-4 w-4" /> : <Eye className="mr-1 h-4 w-4" />}
                        {preview ? t.notes.editMode : t.notes.preview}
                    </Button>
                    {onCancel && (
                        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>{t.notes.cancel}</Button>
                    )}
                    <Button type="button" size="sm" className="hidden sm:inline-flex" onClick={save} disabled={saving}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        {saving ? t.notes.saving : t.notes.save}
                    </Button>
                </div>
            </div>
            {formulaOpen && <FormulaToolbar onInsert={insertAtCursor} />}
            {preview ? (
                <div className="min-h-64 rounded-lg border p-4">
                    <MarkdownRenderer
                        content={content}
                        resolveImageSrc={(src) => {
                            if (src.startsWith('note-image:')) return `/api/notes/images/${src.slice('note-image:'.length)}`;
                            if (src.startsWith('note-image-temp:')) {
                                const key = src.slice('note-image-temp:'.length);
                                return pending.find((image) => image.clientKey === key)?.dataUrl;
                            }
                            return src;
                        }}
                    />
                </div>
            ) : (
                <Textarea
                    ref={textareaRef}
                    value={content}
                    onChange={(event) => { setContent(event.target.value); markDirty(); }}
                    placeholder={t.notes.contentPlaceholder}
                    className="min-h-64 font-mono"
                />
            )}
            {(images.length > 0 || pending.length > 0) && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {images.map((image) => (
                        <div key={image.id} className="space-y-1 rounded border p-2">
                            <img src={image.url} alt="" className="h-16 w-full rounded object-cover" />
                            <div className="flex gap-1">
                                <Button type="button" size="sm" variant="outline" className="h-6 flex-1 px-1 text-xs" onClick={() => { void urlToDataUrl(image.url).then(analyzeImage); }} disabled={analyzing}>OCR</Button>
                                <Button type="button" size="sm" variant="outline" className="h-6 flex-1 px-1 text-xs" onClick={() => insertImage(`note-image:${image.id}`)}>{t.notes.insertImage}</Button>
                                <Button type="button" size="sm" variant="ghost" className="h-6 px-1" onClick={() => { void removeExistingImage(image.id); }}><Trash2 className="h-3 w-3" /></Button>
                            </div>
                        </div>
                    ))}
                    {pending.map((image) => (
                        <div key={image.clientKey} className="space-y-1 rounded border p-2">
                            <img src={image.dataUrl} alt="" className="h-16 w-full rounded object-cover" />
                            <div className="flex gap-1">
                                <Button type="button" size="sm" variant="outline" className="h-6 flex-1 px-1 text-xs" onClick={() => { void analyzeImage(image.dataUrl); }} disabled={analyzing}>OCR</Button>
                                <Button type="button" size="sm" variant="outline" className="h-6 flex-1 px-1 text-xs" onClick={() => insertImage(`note-image-temp:${image.clientKey}`)}>{t.notes.insertImage}</Button>
                                <Button type="button" size="sm" variant="ghost" className="h-6 px-1" onClick={() => setPending((value) => value.filter((item) => item.clientKey !== image.clientKey))}><Trash2 className="h-3 w-3" /></Button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
            {ocrResult && (
                <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                    <p className="font-medium">{ocrResult.summary || t.notes.ocrText}</p>
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" onClick={() => { setContent(ocrResult.text); markDirty(); }}>{t.notes.useOcr}</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => { setContent((value) => `${value}\n${ocrResult.text}`); markDirty(); }}>{t.notes.appendOcr}</Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setOcrResult(null)}>{t.notes.cancel}</Button>
                    </div>
                </div>
            )}
            <details className="rounded-lg border">
                <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{t.notes.moreInfo}</summary>
                <div className="grid gap-3 border-t p-3 sm:grid-cols-2">
                    <label className="space-y-1 text-sm">
                        <span className="text-muted-foreground">{t.notes.subjectNotebook}</span>
                        <select
                            value={subjectId}
                            onChange={(event) => {
                                setSubjectId(event.target.value);
                                setSubjectKey(notebooks.find((item) => item.id === event.target.value)?.subjectKey ?? "");
                                markDirty();
                            }}
                            className="h-9 w-full rounded-md border bg-transparent px-2"
                        >
                            <option value="">—</option>
                            {notebooks.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1 text-sm">
                        <span className="text-muted-foreground">{t.notes.noteDate}</span>
                        <Input type="date" value={noteDate} onChange={(event) => { setNoteDate(event.target.value); markDirty(); }} />
                    </label>
                    <label className="space-y-1 text-sm">
                        <span className="text-muted-foreground">{t.notes.sourceType}</span>
                        <select value={sourceType} onChange={(event) => { setSourceType(event.target.value as NoteSourceType | ""); markDirty(); }} className="h-9 w-full rounded-md border bg-transparent px-2">
                            <option value="">—</option>
                            {NOTE_SOURCE_TYPES.map((item) => <option key={item} value={item}>{t.notes.sourceTypes[item]}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1 text-sm">
                        <span className="text-muted-foreground">{t.notes.sourceLabel}</span>
                        <Input value={sourceLabel} onChange={(event) => { setSourceLabel(event.target.value); markDirty(); }} />
                    </label>
                    <label className="space-y-1 text-sm">
                        <span className="text-muted-foreground">{t.notes.sourceDate}</span>
                        <Input type="date" value={sourceDate} onChange={(event) => { setSourceDate(event.target.value); markDirty(); }} />
                    </label>
                    <div className="space-y-1 text-sm">
                        <span className="text-muted-foreground">{t.notes.tags}</span>
                        <TagInput value={tagNames} onChange={(value) => { setTagNames(value); markDirty(); }} subject={subjectKey || undefined} />
                    </div>
                    {note?.createdByName && (
                        <p className="text-sm text-muted-foreground">{t.notes.recordedBy.replace("{name}", note.createdByName)}</p>
                    )}
                </div>
            </details>
            <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 p-3 backdrop-blur sm:hidden">
                <div className="mx-auto flex max-w-4xl items-center gap-2">
                    <Button type="button" className="flex-1" onClick={save} disabled={saving}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        {saving ? t.notes.saving : t.notes.save}
                    </Button>
                    {onCancel && (
                        <Button type="button" variant="outline" onClick={onCancel}>{t.notes.cancel}</Button>
                    )}
                </div>
            </div>
        </div>
    );
}
