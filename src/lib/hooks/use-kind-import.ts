"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { getErrorMessage } from "@/lib/error-message";
import { frontendLogger } from "@/lib/frontend-logger";
import { toast } from "@/lib/feedback";
import { ImageDecodeError, prepareImage } from "@/lib/image-pipeline";
import type { PreparedImage } from "@/lib/image-pipeline";
import type { ImageRegion } from "@/lib/image-crop";
import { createImportTask } from "@/lib/import/import-task-client";
import { buildKindTaskInput } from "@/lib/import/kind-task-input";
import { renderRegions } from "@/lib/import/question-import-flow";
import type { ImportTaskDetail, ImportTaskKind } from "@/lib/import/import-task-types";
import type { ProgressStatus } from "@/components/ui/progress-feedback";

interface UseKindImportOptions {
    kind: Exclude<ImportTaskKind, "question">;
    language: "zh" | "en";
    targetVocabBookId?: string | null;
    noteKind?: string | null;
    targetSubjectId?: string | null;
    logPrefix?: string;
}

/**
 * 首页的生词 / 笔记拍照流程：单图、单区域裁剪，上传后创建 ImportTask。
 * 不支持多图、多区域与自动分题，这些只属于错题。
 */
export function useKindImport({ kind, language, targetVocabBookId, noteKind, targetSubjectId, logPrefix = "[KindImport]" }: UseKindImportOptions) {
    const { t } = useLanguage();
    const [croppingImage, setCroppingImage] = useState<string | null>(null);
    const [analysisStep, setAnalysisStep] = useState<ProgressStatus>("idle");
    const [pendingTask, setPendingTask] = useState<ImportTaskDetail | null>(null);
    const preparedRef = useRef<PreparedImage | null>(null);

    useEffect(() => () => preparedRef.current?.dispose(), []);

    const selectImage = async (file: File) => {
        setAnalysisStep("reading");
        try {
            const prepared = await prepareImage(file);
            preparedRef.current?.dispose();
            preparedRef.current = prepared;
            setCroppingImage(prepared.previewUrl);
        } catch (error) {
            const message = error instanceof ImageDecodeError
                ? t.upload.decodeErrors[error.code].replace("{format}", error.format.toUpperCase())
                : getErrorMessage(error);
            toast.error(message);
        } finally {
            setAnalysisStep("idle");
        }
    };

    const commitRegions = async (regions: ImageRegion[]) => {
        const prepared = preparedRef.current;
        if (!prepared || regions.length === 0) return;
        setCroppingImage(null);
        setAnalysisStep("compressing");
        try {
            const [image] = await renderRegions(prepared, [regions[0]]);
            setAnalysisStep("uploading");
            const task = await createImportTask(buildKindTaskInput({
                kind,
                image,
                language,
                targetVocabBookId,
                noteKind,
                targetSubjectId,
            }));
            frontendLogger.info(logPrefix, "Kind import task created", { taskId: task.id, kind });
            setPendingTask(task);
        } catch (error) {
            toast.error(getErrorMessage(error));
        } finally {
            setAnalysisStep("idle");
        }
    };

    return {
        croppingImage,
        isCropperOpen: croppingImage !== null,
        analysisStep,
        pendingTask,
        selectImage,
        commitRegions,
        closeCropper: () => setCroppingImage(null),
        dismissTask: () => setPendingTask(null),
    };
}
