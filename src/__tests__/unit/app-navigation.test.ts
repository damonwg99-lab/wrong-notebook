import { describe, expect, it } from "vitest";
import { APP_BRAND, BARE_PATHS, MOBILE_NAV_ITEMS, NAV_ITEMS, PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS, findActiveNavKey, getMobileNavItems, isBarePath } from "@/lib/app-navigation";
import { translations } from "@/lib/translations";

describe("app-navigation", () => {
    it("BARE_PATHS 匹配无导航路径", () => {
        expect(isBarePath("/login")).toBe(true);
        expect(isBarePath("/login?callbackUrl=%2F")).toBe(true);
        expect(isBarePath("/register")).toBe(true);
        expect(isBarePath("/setup")).toBe(true);
        expect(isBarePath("/setup/abc")).toBe(true);
        expect(isBarePath("/print-preview")).toBe(true);
        expect(isBarePath("/exams/abc/print")).toBe(true);
        expect(isBarePath("/exams/123/print")).toBe(true);
        expect(isBarePath("/vocab/print")).toBe(true);
    });

    it("BARE_PATHS 不匹配正常页面", () => {
        expect(isBarePath("/")).toBe(false);
        expect(isBarePath("/notebooks")).toBe(false);
        expect(isBarePath("/exams")).toBe(false);
        expect(isBarePath("/exams/abc")).toBe(false);
        expect(isBarePath("/stats")).toBe(false);
        expect(isBarePath("/vocab")).toBe(false);
        expect(isBarePath("/notes")).toBe(false);
    });

    it("BARE_PATHS 前缀匹配，未锚定结尾（保持原行为）", () => {
        expect(isBarePath("/exams/abc/print-other")).toBe(true);
        expect(isBarePath("/print-preview-other")).toBe(true);
    });

    it("findActiveNavKey 高亮规则", () => {
        expect(findActiveNavKey("/")).toBe("home");
        expect(findActiveNavKey("/notebooks")).toBe("notebooks");
        expect(findActiveNavKey("/notebooks/abc")).toBe("notebooks");
        expect(findActiveNavKey("/error-items/x")).toBe("notebooks");
        expect(findActiveNavKey("/vocab")).toBe("vocab");
        expect(findActiveNavKey("/vocab/abc")).toBe("vocab");
        expect(findActiveNavKey("/notes")).toBe("notes");
        expect(findActiveNavKey("/notes/abc")).toBe("notes");
        expect(findActiveNavKey("/practice/y")).toBe("practice");
        expect(findActiveNavKey("/review")).toBe("review");
        expect(findActiveNavKey("/review/today")).toBe("review");
        expect(findActiveNavKey("/stats")).toBe("stats");
        expect(findActiveNavKey("/tags")).toBe("stats");
        expect(findActiveNavKey("/exams")).toBe("exams");
        expect(findActiveNavKey("/exams/1")).toBe("exams");
        expect(findActiveNavKey("/more")).toBe("more");
        expect(findActiveNavKey("/unknown")).toBeNull();
    });

    it("每个导航项 key 都存在于中英 translations 的 nav 中", () => {
        const enNav = translations.en.nav;
        const zhNav = translations.zh.nav;
        for (const item of NAV_ITEMS) {
            expect(enNav[item.key]).toBeDefined();
            expect(zhNav[item.key]).toBeDefined();
        }
    });

    it("导航项 icon 与 href 均存在", () => {
        for (const item of NAV_ITEMS) {
            expect(item.href).toBeTruthy();
            expect(item.icon).toBeTruthy();
        }
    });

    it("手机底部 5 个入口为首页/错题本/生词/笔记/更多", () => {
        expect(MOBILE_NAV_ITEMS.map((item) => item.key)).toEqual(["home", "notebooks", "vocab", "notes", "more"]);
        expect(getMobileNavItems().map((item) => item.key)).toEqual(["home", "notebooks", "vocab", "notes", "more"]);
        for (const item of MOBILE_NAV_ITEMS) {
            const source = NAV_ITEMS.find((nav) => nav.key === item.key);
            expect(source).toBeDefined();
            expect(item.href).toBe(source!.href);
            expect(item.icon).toBe(source!.icon);
        }
    });

    it("次要入口收进更多，更多页高亮", () => {
        expect(PRIMARY_NAV_ITEMS.map((item) => item.key)).toEqual(["home", "notebooks", "vocab", "notes"]);
        expect(SECONDARY_NAV_ITEMS.map((item) => item.key)).toEqual(["review", "practice", "exams", "banks", "stats"]);
        const more = MOBILE_NAV_ITEMS.find((item) => item.key === "more")!;
        for (const path of ["/review", "/practice", "/exams", "/banks", "/stats", "/more"]) {
            expect(more.match(path)).toBe(true);
        }
        expect(more.match("/vocab")).toBe(false);
        expect(NAV_ITEMS).toHaveLength(10);
    });

    it("桌面主入口按顺序排列", () => {
        expect(PRIMARY_NAV_ITEMS.map((item) => item.key)).toEqual(["home", "notebooks", "vocab", "notes"]);
        expect(translations.zh.nav.vocab).toBe("生词");
        expect(translations.zh.nav.notes).toBe("笔记");
        expect(translations.zh.nav.more).toBe("更多");
        expect(translations.zh.nav.study).toBe("学习");
    });

    it("APP_BRAND 默认图标路径", () => {
        expect(APP_BRAND.iconSrc).toBe("/icons/icon.png");
    });

    it("BARE_PATHS 与 isBarePath 行为一致", () => {
        const paths = ["/", "/login", "/print-preview", "/exams/1/print", "/notebooks", "/stats", "/vocab/print", "/unknown"];
        for (const p of paths) {
            expect(isBarePath(p)).toBe(BARE_PATHS.some((r) => r.test(p)));
        }
    });
});
