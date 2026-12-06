"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLanguage } from "@/contexts/LanguageContext";
import { SECONDARY_NAV_ITEMS } from "@/lib/app-navigation";
import { cn } from "@/lib/utils";

export function StudyMenu() {
    const { t } = useLanguage();
    const pathname = usePathname() || "/";
    const active = SECONDARY_NAV_ITEMS.some((item) => item.match(pathname));
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className={cn("gap-1 px-2 text-xs lg:px-3 lg:text-sm", active && "bg-accent text-accent-foreground")}>
                    {t.nav.study}
                    <ChevronDown className="h-3.5 w-3.5" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
                {SECONDARY_NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    return (
                        <DropdownMenuItem key={item.key} asChild>
                            <Link href={item.href} className="cursor-pointer">
                                <Icon className="mr-2 h-4 w-4" />
                                {t.nav[item.key]}
                            </Link>
                        </DropdownMenuItem>
                    );
                })}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
