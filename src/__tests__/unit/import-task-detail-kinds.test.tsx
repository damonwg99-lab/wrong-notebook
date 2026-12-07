// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImportTaskKindView } from "@/components/import-tasks/import-task-kind-view";
import { LanguageProvider } from "@/contexts/LanguageContext";
import type { ImportTaskDetail } from "@/lib/import/import-task-types";

const base: ImportTaskDetail = {
    id: "t1",
    kind: "question",
    status: "review",
    mode: "review",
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
    unread: true,
    attempts: 1,
    timings: {},
    createdAt: "",
    finishedAt: null,
    result: null,
    imageData: null,
    paperLevel: null,
    source: null,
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

async function renderView(task: ImportTaskDetail) {
    await act(async () => {
        root.render(
            <LanguageProvider>
                <ImportTaskKindView task={task} onConfirmVocab={vi.fn()} onRetry={vi.fn()} onDiscard={vi.fn()} />
            </LanguageProvider>,
        );
    });
}

const byTestId = (id: string) => container.querySelector(`[data-testid="${id}"]`);

describe("识别任务详情按类型渲染", () => {
    it("生词任务显示候选勾选列表", async () => {
        await renderView({
            ...base,
            kind: "vocab",
            result: {
                candidates: [{
                    surface: "running", lemma: "run", phonetic: null, pos: null, meaningZh: "跑",
                    tags: [], occurrences: 1, inGrade: false, exampleEn: null, exampleZh: null, sourceText: null,
                }],
                textLength: 10,
            },
        });
        expect(byTestId("vocab-task-review")).toBeTruthy();
        expect(byTestId("vocab-candidate-list")).toBeTruthy();
    });

    it("生词任务候选为空时显示可重试", async () => {
        await renderView({ ...base, kind: "vocab", result: { candidates: [], textLength: 0 } });
        expect(byTestId("vocab-task-empty")).toBeTruthy();
    });

    it("笔记任务显示编辑笔记链接", async () => {
        await renderView({
            ...base,
            kind: "note",
            status: "saved",
            link: "/notes/n1?edit=1",
            result: { noteId: "n1", title: "课堂笔记", text: "", summary: "摘要", tags: [] },
        });
        expect(byTestId("note-task-result")).toBeTruthy();
        expect(byTestId("note-task-link")?.getAttribute("href")).toBe("/notes/n1?edit=1");
    });
});
