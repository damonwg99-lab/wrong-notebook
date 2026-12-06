"use client";

import Link from "next/link";
import { Camera, FileText, Bookmark, PenLine } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export function QuickCapture() {
    const { t } = useLanguage();
    const items = [
        { href: "/?input=image", icon: Camera, label: t.home.captureMistake },
        { href: "/notes/new?kind=classroom", icon: FileText, label: t.home.captureNote },
        { href: "/vocab?capture=1", icon: Bookmark, label: t.home.captureReading },
        { href: "/?input=direct", icon: PenLine, label: t.home.manualInput },
    ];
    return (
        <div className="grid grid-cols-2 gap-2">
            {items.map((item) => {
                const Icon = item.icon;
                return (
                    <Link key={item.href} href={item.href} className="flex items-center gap-2 rounded-xl border bg-card p-3 text-sm transition-colors hover:border-primary/40 hover:bg-muted/40">
                        <Icon className="h-4 w-4 shrink-0 text-primary" />
                        <span className="line-clamp-1">{item.label}</span>
                    </Link>
                );
            })}
        </div>
    );
}
