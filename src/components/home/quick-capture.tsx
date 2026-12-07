"use client";

import Link from "next/link";
import { Camera, FileText, Bookmark, PenLine } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export function QuickCapture() {
    const { t } = useLanguage();
    // 全部回到首页的统一录入，并显式指定类型，避免沿用上次选择的生词/笔记
    const items = [
        { href: "/?kind=question&input=image", icon: Camera, label: t.home.captureMistake },
        { href: "/?kind=note&input=image", icon: FileText, label: t.home.captureNote },
        { href: "/?kind=vocab&input=image", icon: Bookmark, label: t.home.captureReading },
        { href: "/?kind=question&input=direct", icon: PenLine, label: t.home.manualInput },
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
