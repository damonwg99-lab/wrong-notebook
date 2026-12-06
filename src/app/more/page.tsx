"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { SECONDARY_NAV_ITEMS } from "@/lib/app-navigation";
import { usePageTitle } from "@/lib/page-title";

export default function MorePage() {
    const { t } = useLanguage();
    const { data: session } = useSession();
    usePageTitle(t.nav.more);
    const isAdmin = session?.user?.role === "admin";
    return (
        <div className="mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-6">
            <PageHeader title={t.nav.more} />
            <section className="space-y-2">
                <h2 className="text-sm font-medium text-muted-foreground">{t.nav.study}</h2>
                <div className="grid gap-2 sm:grid-cols-2">
                    {SECONDARY_NAV_ITEMS.map((item) => {
                        const Icon = item.icon;
                        return (
                            <Link key={item.key} href={item.href}>
                                <Card className="transition-colors hover:border-primary/40">
                                    <CardContent className="flex items-center gap-3 p-4">
                                        <Icon className="h-5 w-5 text-primary" />
                                        <span className="flex-1 font-medium">{t.nav[item.key]}</span>
                                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                                    </CardContent>
                                </Card>
                            </Link>
                        );
                    })}
                </div>
            </section>
            {isAdmin && (
                <section className="space-y-2">
                    <h2 className="text-sm font-medium text-muted-foreground">{t.nav.menu}</h2>
                    <Link href="/admin">
                        <Card className="transition-colors hover:border-primary/40">
                            <CardContent className="flex items-center justify-between p-4">
                                <span className="font-medium">{t.nav.admin}</span>
                                <ChevronRight className="h-4 w-4 text-muted-foreground" />
                            </CardContent>
                        </Card>
                    </Link>
                </section>
            )}
        </div>
    );
}
