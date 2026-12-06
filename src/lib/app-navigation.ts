import type { LucideIcon } from "lucide-react";
import { BarChart3, BookOpen, Bookmark, CalendarCheck, FileText, LibraryBig, Menu, NotebookPen, PlusCircle, Sparkles } from "lucide-react";
import type { translations } from "@/lib/translations";

/** 导航项 key：对应 translations 中 t.nav 的翻译 key */
export type NavKey = keyof typeof translations.en.nav;

export interface NavItem {
    key: NavKey;
    href: string;
    icon: LucideIcon;
    match: (pathname: string) => boolean;
}

/** 登录、注册与打印页不显示导航 */
export const BARE_PATHS: RegExp[] = [/^\/login/, /^\/register/, /^\/setup/, /^\/print-preview/, /^\/exams\/[^/]+\/print/, /^\/vocab\/print/];

const MORE_MATCH = (p: string) => (
    p.startsWith("/review")
    || p.startsWith("/practice")
    || p.startsWith("/exams")
    || p.startsWith("/banks")
    || p.startsWith("/stats")
    || p.startsWith("/tags")
    || p === "/more"
);

/** 桌面顶栏与移动底栏的主入口 */
export const PRIMARY_NAV_ITEMS: NavItem[] = [
    { key: "home", href: "/", icon: PlusCircle, match: (p) => p === "/" },
    {
        key: "notebooks",
        href: "/notebooks",
        icon: BookOpen,
        match: (p) => p.startsWith("/notebooks") || p.startsWith("/error-items"),
    },
    { key: "vocab", href: "/vocab", icon: Bookmark, match: (p) => p.startsWith("/vocab") && !p.startsWith("/vocab/print") },
    { key: "notes", href: "/notes", icon: NotebookPen, match: (p) => p.startsWith("/notes") },
];

/** 收进桌面「学习」下拉与移动「更多」页的次要入口 */
export const SECONDARY_NAV_ITEMS: NavItem[] = [
    { key: "review", href: "/review", icon: CalendarCheck, match: (p) => p.startsWith("/review") },
    { key: "practice", href: "/practice", icon: Sparkles, match: (p) => p.startsWith("/practice") },
    { key: "exams", href: "/exams", icon: FileText, match: (p) => p.startsWith("/exams") },
    { key: "banks", href: "/banks", icon: LibraryBig, match: (p) => p.startsWith("/banks") },
    { key: "stats", href: "/stats", icon: BarChart3, match: (p) => p.startsWith("/stats") || p.startsWith("/tags") },
];

export const MORE_NAV_ITEM: NavItem = { key: "more", href: "/more", icon: Menu, match: MORE_MATCH };

/** 全部导航项，供 findActiveNavKey 使用 */
export const NAV_ITEMS: NavItem[] = [...PRIMARY_NAV_ITEMS, ...SECONDARY_NAV_ITEMS, MORE_NAV_ITEM];

/** 手机底部 5 个入口 */
export const MOBILE_NAV_ITEMS: NavItem[] = [...PRIMARY_NAV_ITEMS, MORE_NAV_ITEM];

/** 兼容旧导出：旧调用方不再需要传入第 4 个入口。 */
export function getMobileNavItems(): NavItem[] {
    return MOBILE_NAV_ITEMS;
}

/** 品牌配置：fork 项目可替换图标路径 */
export const APP_BRAND = { iconSrc: "/icons/icon.png" } as const;

/** 当前路径是否不显示导航 */
export function isBarePath(pathname: string): boolean {
    return BARE_PATHS.some((pattern) => pattern.test(pathname));
}

/** 返回第一个 match 的导航项 key；无匹配返回 null */
export function findActiveNavKey(pathname: string): NavKey | null {
    const item = NAV_ITEMS.find((nav) => nav.match(pathname));
    return item ? item.key : null;
}
