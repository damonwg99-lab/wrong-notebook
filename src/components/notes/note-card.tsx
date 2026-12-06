"use client";

import Link from "next/link";
import { ImageIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import type { NoteListItem } from "@/types/note";

export function NoteCard({ note }: { note: NoteListItem }) {
    const { t } = useLanguage();
    const date = new Date(note.noteDate).toLocaleDateString();
    const kindLabel = t.notes.kinds[note.kind as keyof typeof t.notes.kinds] ?? note.kind;
    return (
        <Link href={`/notes/${note.id}`} className="block">
            <Card className="h-full transition-colors hover:border-primary/40">
                <CardContent className="flex gap-3 p-4">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
                        {note.thumbnailUrl ? (
                            <img src={note.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                            <ImageIcon className="h-6 w-6 text-muted-foreground" />
                        )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                            <h3 className="line-clamp-1 font-medium">{note.title}</h3>
                            <span className="shrink-0 text-xs text-muted-foreground">{date}</span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                            <Badge variant="secondary">{kindLabel}</Badge>
                            {note.sourceType && <Badge variant="outline">{t.notes.sourceTypes[note.sourceType as keyof typeof t.notes.sourceTypes] ?? note.sourceType}</Badge>}
                            {note.tags.slice(0, 2).map((tag) => <Badge key={tag.id} variant="outline">{tag.name}</Badge>)}
                        </div>
                        <p className="line-clamp-1 text-xs text-muted-foreground">
                            {note.createdByName ? t.notes.recordedBy.replace("{name}", note.createdByName) : ""}
                            {note.sourceLabel ? ` · ${note.sourceLabel}` : ""}
                        </p>
                    </div>
                </CardContent>
            </Card>
        </Link>
    );
}
