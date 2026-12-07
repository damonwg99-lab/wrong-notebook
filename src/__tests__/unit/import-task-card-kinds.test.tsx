// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImportTaskCard } from "@/components/import-tasks/import-task-card";
import { LanguageProvider } from "@/contexts/LanguageContext";
import type { ImportTaskSummary } from "@/lib/import/import-task-types";

vi.mock("@/contexts/QuestionNumberingContext", () => ({
    useQuestionNo: () => () => null,
}));
vi.mock("@/contexts/TimeZoneContext", () => ({
    useTimeZone: () => ({ timeZone: "Asia/Shanghai" }),
}));

const base: ImportTaskSummary = {
    id: "t1",
    kind: "question",
    status: "saved",
    mode: "auto",
    subjectId: null,
    targetSubjectId: null,
    targetVocabBookId: null,
    noteKind: null,
    entityType: null,
    entityId: null,
    link: null,
    excerpt: null,
    batchId: null,
    batchItemKey: null,
    error: null,
    errorItemId: null,
    errorItemShortId: null,
    errorItemSeqNo: null,
    notebookName: null,
    duplicate: false,
    hasResult: true,
    unread: false,
    attempts: 1,
    timings: {},
    createdAt: new Date().toISOString(),
    finishedAt: null,
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

async function renderCard(task: ImportTaskSummary, props: Record<string, unknown> = {}) {
    await act(async () => {
        root.render(
            <LanguageProvider>
                <ImportTaskCard task={task} {...props} />
            </LanguageProvider>,
        );
    });
}

describe("识别任务卡片按类型展示", () => {
    it("生词任务按钮为选择生词", async () => {
        await renderCard({ ...base, kind: "vocab", status: "review" }, { onReview: vi.fn() });
        expect(container.textContent).toContain("选择生词");
    });

    it("笔记任务显示编辑笔记", async () => {
        await renderCard({ ...base, kind: "note", status: "saved", link: "/notes/n1?edit=1" });
        expect(container.textContent).toContain("编辑笔记");
    });

    it("笔记任务不显示错题已删除", async () => {
        await renderCard({ ...base, kind: "note", status: "saved", errorItemId: null });
        expect(container.textContent).not.toContain("错题已删除");
    });
});
