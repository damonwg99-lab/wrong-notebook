"use client";

import Link from "next/link";
import { BookOpen, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import type { VocabBookSummary } from "@/types/vocab";

interface VocabBookCardProps {
    book: VocabBookSummary;
    onDelete: (book: VocabBookSummary) => void;
}

export function VocabBookCard({ book, onDelete }: VocabBookCardProps) {
    const { t } = useLanguage();
    return (
        <Card className="relative transition-colors hover:border-primary/40">
            <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                    <BookOpen className="h-4 w-4 text-primary" />
                    <Link href={`/vocab/${book.id}`} className="min-w-0 flex-1 truncate hover:underline">
                        {book.name}
                    </Link>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        onClick={() => onDelete(book)}
                        aria-label={t.vocab.delete}
                    >
                        <Trash2 className="h-4 w-4" />
                    </Button>
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                    <Badge variant="secondary">{book.wordCount} {t.vocab.words}</Badge>
                    <Badge variant="outline">{book.newCount} {t.vocab.newWords}</Badge>
                    <Badge variant="outline">{book.dueCount} {t.vocab.dueWords}</Badge>
                </div>
                <div className="flex gap-2">
                    <Button asChild size="sm" className="flex-1">
                        <Link href={`/vocab/${book.id}`}>{t.vocab.words}</Link>
                    </Button>
                    <Button asChild size="sm" variant="outline" className="flex-1">
                        <Link href={`/vocab/review?bookId=${book.id}`}>{t.vocab.review}</Link>
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}
