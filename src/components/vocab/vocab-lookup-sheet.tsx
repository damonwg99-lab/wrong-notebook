"use client";

import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/feedback";
import type { VocabLookup, VocabWordItem } from "@/types/vocab";

interface VocabLookupSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    bookId: string;
    onAdded?: () => void;
}

export function VocabLookupSheet({ open, onOpenChange, bookId, onAdded }: VocabLookupSheetProps) {
    const { t } = useLanguage();
    const [word, setWord] = useState("");
    const [lookup, setLookup] = useState<VocabLookup | null>(null);
    const [notFound, setNotFound] = useState(false);
    const [loading, setLoading] = useState(false);
    const [adding, setAdding] = useState(false);

    const search = async () => {
        if (!word.trim()) return;
        setLoading(true);
        setNotFound(false);
        setLookup(null);
        try {
            const result = await apiClient.get<{ found: boolean; lookup?: VocabLookup }>(`/api/vocab/lookup?word=${encodeURIComponent(word.trim())}`);
            if (result.found && result.lookup) setLookup(result.lookup);
            else setNotFound(true);
        } catch {
            toast.error(t.vocab.loadFailed);
        } finally {
            setLoading(false);
        }
    };

    const add = async () => {
        if (!lookup) return;
        setAdding(true);
        try {
            await apiClient.post<VocabWordItem>("/api/vocab/words", {
                bookId,
                lemma: lookup.lemma,
                surface: lookup.word,
                phonetic: lookup.phonetic,
                pos: lookup.pos,
                meaningZh: lookup.meaningZh,
            });
            toast.success(t.vocab.add);
            onOpenChange(false);
            onAdded?.();
        } catch {
            toast.error(t.vocab.loadFailed);
        } finally {
            setAdding(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>{t.vocab.manualAdd}</DialogTitle>
                    <DialogDescription>{t.vocab.lookupHint}</DialogDescription>
                </DialogHeader>
                <div className="flex gap-2">
                    <Input
                        value={word}
                        onChange={(event) => setWord(event.target.value)}
                        onKeyDown={(event) => { if (event.key === "Enter") void search(); }}
                        placeholder={t.vocab.word}
                    />
                    <Button type="button" onClick={search} disabled={loading || !word.trim()}>
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                    </Button>
                </div>
                {notFound && <p className="text-sm text-muted-foreground">{t.vocab.notFound}</p>}
                {lookup && (
                    <div className="space-y-2 rounded-lg border p-4">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xl font-semibold">{lookup.word}</span>
                            {lookup.phonetic && <span className="text-sm text-muted-foreground">/{lookup.phonetic}/</span>}
                            {lookup.pos && <span className="text-xs text-muted-foreground">{lookup.pos}</span>}
                        </div>
                        <p className="text-sm">{lookup.meaningZh}</p>
                    </div>
                )}
                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t.vocab.cancel}</Button>
                    <Button type="button" onClick={add} disabled={adding || !lookup}>
                        {adding && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {t.vocab.addToBook}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
