"use client";

import Link from "next/link";
import { CalendarCheck, Bookmark, ChevronRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";

interface TodayTasksProps {
    dueCount: number | null;
    vocabDueCount: number | null;
}

export function TodayTasks({ dueCount, vocabDueCount }: TodayTasksProps) {
    const { t } = useLanguage();
    const rows = [
        { href: "/review", icon: CalendarCheck, label: t.home.mistakeReview, value: dueCount },
        { href: "/vocab/review", icon: Bookmark, label: t.home.vocabReview, value: vocabDueCount },
    ];
    return (
        <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">{t.home.todayTasks}</CardTitle></CardHeader>
            <CardContent className="divide-y">
                {rows.map((row) => {
                    const Icon = row.icon;
                    return (
                        <Link key={row.href} href={row.href} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                            <Icon className="h-4 w-4 text-primary" />
                            <span className="flex-1 text-sm">{row.label}</span>
                            <span className="text-lg font-semibold tabular-nums">{row.value ?? "–"}</span>
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        </Link>
                    );
                })}
            </CardContent>
        </Card>
    );
}
