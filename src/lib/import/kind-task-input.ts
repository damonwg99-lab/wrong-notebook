import type { CreateImportTaskInput } from "@/lib/import/import-task-client";
import type { ImportTaskKind } from "@/lib/import/import-task-types";

export interface KindTaskInputOptions {
    kind: Exclude<ImportTaskKind, "question">;
    image: { dataUrl: string };
    language: "zh" | "en";
    /** 生词任务的目标生词本 */
    targetVocabBookId?: string | null;
    /** 笔记任务的笔记类型（六类之一） */
    noteKind?: string | null;
    /** 笔记任务的学科 */
    targetSubjectId?: string | null;
}

/**
 * 生词 / 笔记拍照任务的请求参数：只携带该类型需要的字段，
 * 避免把生词本 ID 写进笔记任务、把笔记类型写进生词任务。
 */
export function buildKindTaskInput({ kind, image, language, targetVocabBookId, noteKind, targetSubjectId }: KindTaskInputOptions): CreateImportTaskInput {
    return {
        kind,
        imageBase64: image.dataUrl,
        language,
        targetVocabBookId: kind === "vocab" ? targetVocabBookId ?? null : null,
        noteKind: kind === "note" ? noteKind ?? null : null,
        targetSubjectId: kind === "note" ? targetSubjectId ?? null : null,
    };
}
