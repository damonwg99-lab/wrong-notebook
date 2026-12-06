"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/feedback";
import type { VocabCandidate, VocabExtractResponse } from "@/types/vocab";

export interface VocabExtractSource {
    errorItemId?: string;
    noteId?: string;
    text?: string;
}

interface VocabExtractDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    bookId?: string;
    source?: VocabExtractSource;
    onAdded?: () => void;
}

export function VocabExtractDialog({ open, onOpenChange, bookId, source, onAdded }: VocabExtractDialogProps) {
    const { t } = useLanguage();
    const [text, setText] = useState(source?.text ?? "");
    const [candidates, setCandidates] = useState<VocabCandidate[]>([]);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [extracting, setExtracting] = useState(false);
    const [adding, setAdding] = useState(false);
    const [recognizing, setRecognizing] = useState(false);
    const [targetBookId, setTargetBookId] = useState(bookId ?? "");

    const handleOpenChange = async (next: boolean) => {
        if (next) {
            setText(source?.text ?? "");
            setCandidates([]);
            setSelected(new Set());
            if (bookId) {
                setTargetBookId(bookId);
            } else {
                try {
                    const result = await apiClient.get<{ items: Array<{ id: string }> }>("/api/vocab/books");
                    setTargetBookId(result.items[0]?.id ?? "");
                } catch {
                    setTargetBookId("");
                }
            }
        }
        onOpenChange(next);
    };

    const selectedCandidates = useMemo(
        () => candidates.filter((candidate) => selected.has(candidate.lemma)),
        [candidates, selected],
    );

    const recognize = async (file: File) => {
        setRecognizing(true);
        try {
            const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => reject(reader.error);
                reader.readAsDataURL(file);
            });
            const result = await apiClient.post<{ text: string }>("/api/vocab/recognize", {
                imageBase64: dataUrl,
                mimeType: file.type || "image/jpeg",
            });
            setText(result.text);
        } catch {
            toast.error(t.vocab.loadFailed);
        } finally {
            setRecognizing(false);
        }
    };

    const extract = async () => {        setExtracting(true);
        try {
            const result = await apiClient.post<VocabExtractResponse>("/api/vocab/extract", {
                ...(source?.errorItemId ? { errorItemId: source.errorItemId } : {}),
                ...(source?.noteId ? { noteId: source.noteId } : {}),
                ...(!source?.errorItemId && !source?.noteId ? { text: text.trim() } : {}),
                bookId: targetBookId,
            });
            setCandidates(result.candidates);
            setSelected(new Set(result.candidates.map((candidate) => candidate.lemma)));
            if (result.candidates.length === 0) toast.info(t.vocab.notFound);
        } catch {
            toast.error(t.vocab.loadFailed);
        } finally {
            setExtracting(false);
        }
    };

    const addSelected = async () => {
        if (selectedCandidates.length === 0) return;
        setAdding(true);
        try {
            await apiClient.post<{ added: number; skipped: number }>("/api/vocab/words/bulk", {
                bookId: targetBookId,
                words: selectedCandidates,
                ...(source?.errorItemId ? { sourceErrorItemId: source.errorItemId } : {}),
            });
            toast.success(`${t.vocab.addSelected}：${selectedCandidates.length}`);
            onOpenChange(false);
            onAdded?.();
        } catch {
            toast.error(t.vocab.loadFailed);
        } finally {
            setAdding(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{t.vocab.extractTitle}</DialogTitle>
                    <DialogDescription>{t.vocab.extractHint}</DialogDescription>
                </DialogHeader>
                {!source?.errorItemId && !source?.noteId && (
                    <div className="space-y-2">
                        <Textarea
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                            placeholder={t.vocab.pasteText}
                            className="min-h-32"
                        />
                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted">
                            {recognizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="text-lg leading-none">📷</span>}
                            {t.vocab.capture}
                            <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                className="hidden"
                                disabled={recognizing}
                                onChange={(event) => {
                                    const file = event.target.files?.[0];
                                    if (file) void recognize(file);
                                    event.target.value = "";
                                }}
                            />
                        </label>
                    </div>
                )}
                <div className="flex items-center justify-between gap-2">
                    <Button type="button" variant="outline" onClick={extract} disabled={extracting || !targetBookId || (!text.trim() && !source?.errorItemId && !source?.noteId)}>
                        {extracting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {t.vocab.extract}
                    </Button>
                    {candidates.length > 0 && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelected(new Set(candidates.map((candidate) => candidate.lemma)))}
                        >
                            {t.vocab.selectAll}
                        </Button>
                    )}
                </div>
                <div className="space-y-2">
                    {candidates.map((candidate) => (
                        <label key={candidate.lemma} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 hover:bg-muted/50">
                            <Checkbox
                                checked={selected.has(candidate.lemma)}
                                onCheckedChange={(checked) => {
                                    const next = new Set(selected);
                                    if (checked === true) next.add(candidate.lemma);
                                    else next.delete(candidate.lemma);
                                    setSelected(next);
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
                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t.vocab.cancel}</Button>
                    <Button type="button" onClick={addSelected} disabled={adding || selectedCandidates.length === 0}>
                        {adding && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {t.vocab.addSelected}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
