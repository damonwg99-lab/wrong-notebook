"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import type { NoteListResponse } from "@/types/note";

export function RecentNotes() {
    const { t } = useLanguage();
    const [notes, setNotes] = useState<NoteListResponse["items"]>([]);

    useEffect(() => {
        apiClient.get<NoteListResponse>("/api/notes?pageSize=3")
            .then((result) => setNotes(result.items))
            .catch(() => undefined);
    }, []);

    if (notes.length === 0) return null;
    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium text-muted-foreground">{t.home.recentNotes}</h2>
                <Link href="/notes" className="flex items-center text-xs text-muted-foreground hover:text-foreground">
                    {t.notes.list}<ChevronRight className="h-3 w-3" />
                </Link>
            </div>
            <div className="divide-y rounded-xl border">
                {notes.map((note) => (
                    <Link key={note.id} href={`/notes/${note.id}`} className="flex items-center gap-3 p-3 text-sm hover:bg-muted/40">
                        <span className="line-clamp-1 flex-1 font-medium">{note.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{new Date(note.noteDate).toLocaleDateString()}</span>
                    </Link>
                ))}
            </div>
        </div>
    );
}
